"""Campaign service — complex queries and result aggregation."""

import asyncpg
from fastapi import HTTPException, status

from app.schemas.campaign import (
    CampaignResults,
    CandidateResult,
    PostResult,
)


async def get_campaign_with_results(
    conn: asyncpg.Connection,
    campaign_id: str,
) -> CampaignResults:
    """Return a live results snapshot for a campaign.

    Fetches the campaign, then all posts ordered by ``sort_order``, then all
    candidates ordered by ``vote_count DESC`` per post.  Percentages are
    calculated per-post (relative to total votes in that post).

    Args:
        conn: Active asyncpg database connection.
        campaign_id: UUID string of the target campaign.

    Returns:
        ``CampaignResults`` with a nested list of posts and their candidates.

    Raises:
        HTTP 404 if the campaign does not exist.
    """
    campaign_row = await conn.fetchrow(
        "SELECT id, title FROM campaigns WHERE id = $1",
        campaign_id,
    )
    if campaign_row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")

    post_rows = await conn.fetch(
        """
        SELECT id, title
        FROM posts
        WHERE campaign_id = $1
        ORDER BY sort_order, created_at
        """,
        campaign_id,
    )

    candidate_rows = await conn.fetch(
        """
        SELECT id, post_id, name, vote_count
        FROM candidates
        WHERE campaign_id = $1
        ORDER BY post_id, vote_count DESC
        """,
        campaign_id,
    )

    # Index candidates by post_id for O(1) look-up
    cand_map: dict[str, list[dict]] = {}
    for c in candidate_rows:
        pid = str(c["post_id"])
        cand_map.setdefault(pid, []).append(dict(c))

    post_results: list[PostResult] = []
    for post in post_rows:
        pid = str(post["id"])
        candidates_for_post = cand_map.get(pid, [])
        total_votes = sum(c["vote_count"] for c in candidates_for_post)

        candidate_results = [
            CandidateResult(
                candidate_id=str(c["id"]),
                candidate_name=c["name"],
                vote_count=c["vote_count"],
                percentage=(
                    round(c["vote_count"] / total_votes * 100, 2) if total_votes > 0 else 0.0
                ),
            )
            for c in candidates_for_post
        ]

        post_results.append(
            PostResult(
                post_id=pid,
                post_title=post["title"],
                total_votes=total_votes,
                candidates=candidate_results,
            )
        )

    return CampaignResults(
        campaign_id=str(campaign_row["id"]),
        campaign_title=campaign_row["title"],
        posts=post_results,
    )


async def update_vote_counts(
    conn: asyncpg.Connection,
    candidate_id: str,
    delta: int,
) -> None:
    """Atomically increment a candidate's cached vote count by ``delta``.

    This is an application-level escape hatch for manual corrections or
    bulk imports.  In normal operation, vote counts are updated by the
    ``trg_sync_candidate_votes`` database trigger when a ``vote_transaction``
    transitions to ``'successful'``.

    Args:
        conn: Active asyncpg database connection.
        candidate_id: UUID of the candidate to update.
        delta: Number of votes to add (positive) or subtract (negative).

    Raises:
        HTTP 404 if the candidate does not exist.
        HTTP 400 if ``delta`` would make ``vote_count`` negative.
    """
    row = await conn.fetchrow(
        "SELECT vote_count FROM candidates WHERE id = $1",
        candidate_id,
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate not found")

    new_count = row["vote_count"] + delta
    if new_count < 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Delta would result in negative vote count ({new_count})",
        )

    await conn.execute(
        "UPDATE candidates SET vote_count = $1 WHERE id = $2",
        new_count,
        candidate_id,
    )
