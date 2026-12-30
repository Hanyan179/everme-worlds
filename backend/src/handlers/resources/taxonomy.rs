//! The main taxonomy uses ids; published working copies intentionally store
//! names. Keep both forms aligned and invalidate all affected editor snapshots
//! in the same transaction as a rename or removal.
use sqlx::SqliteConnection;

async fn invalidate_auxiliary(conn: &mut SqliteConnection, id: i64, tag: bool) -> Result<(), sqlx::Error> {
    let source = if tag {
        "SELECT key FROM resource_tags WHERE tag_id=?"
    } else {
        "SELECT key FROM resource_meta WHERE category_id=?"
    };
    for sql in [
        format!("UPDATE resource_assets SET revision=revision+1 WHERE 'image:'||id IN ({source})"),
        format!("UPDATE recordings SET revision=revision+1 WHERE 'recording:'||id IN ({source})"),
        format!(
            "UPDATE page_content AS p SET value=json_set(p.value,'$.revision',(p.value->>'$.revision')+1)
            WHERE p.key='reading_library' AND EXISTS(SELECT 1 FROM json_each(p.value,'$.items') j
            WHERE 'resource:'||(j.value->>'$.id') IN ({source}))"
        ),
        format!(
            "UPDATE resource_meta SET bookmark_revision=(SELECT value->>'$.revision'
             FROM page_content WHERE key='reading_library'),bookmark_updated_at=CURRENT_TIMESTAMP
             WHERE key GLOB 'resource:*' AND key IN ({source})"
        ),
    ] {
        sqlx::query(sqlx::AssertSqlSafe(sql.as_str())).bind(id).execute(&mut *conn).await?;
    }
    Ok(())
}

pub(in crate::handlers) async fn category_change(
    conn: &mut SqliteConnection,
    id: i64,
    old: &str,
    next: Option<&str>,
) -> Result<(), sqlx::Error> {
    invalidate_auxiliary(conn, id, false).await?;
    // The normal posts.category update below already advances live revisions.
    sqlx::query(
        "UPDATE posts SET content_revision=content_revision+1 WHERE category IS NOT ?1 AND
        'document:'||id IN (SELECT key FROM resource_edits WHERE body->>'$.category'=?1)",
    )
    .bind(old)
    .execute(&mut *conn)
    .await?;
    sqlx::query(
        "UPDATE thoughts SET review_revision=review_revision+1 WHERE category_id=? OR
        'thought:'||id IN (SELECT key FROM resource_edits WHERE body->>'$.category'=?)",
    )
    .bind(id)
    .bind(old)
    .execute(&mut *conn)
    .await?;
    sqlx::query("UPDATE resource_edits SET body=json_set(body,'$.category',?) WHERE body->>'$.category'=?")
        .bind(next)
        .bind(old)
        .execute(conn)
        .await?;
    Ok(())
}

pub(in crate::handlers) async fn tag_change(
    conn: &mut SqliteConnection,
    id: i64,
    next: Option<&str>,
) -> Result<(), sqlx::Error> {
    let Some(old): Option<String> =
        sqlx::query_scalar("SELECT name FROM tags WHERE id=?").bind(id).fetch_optional(&mut *conn).await?
    else {
        return Ok(());
    };
    if next == Some(old.as_str()) {
        return Ok(());
    }
    invalidate_auxiliary(conn, id, true).await?;
    sqlx::query("UPDATE posts SET content_revision=content_revision+1 WHERE id IN (SELECT post_id FROM post_tags WHERE tag_id=?)
        OR 'document:'||id IN (SELECT e.key FROM resource_edits e,json_each(e.body,'$.tags') j WHERE j.value=?)")
        .bind(id).bind(&old).execute(&mut *conn).await?;
    sqlx::query("UPDATE thoughts SET review_revision=review_revision+1 WHERE id IN (SELECT thought_id FROM thought_tags WHERE tag_id=?)
        OR 'thought:'||id IN (SELECT e.key FROM resource_edits e,json_each(e.body,'$.tags') j WHERE j.value=?)")
        .bind(id).bind(&old).execute(&mut *conn).await?;
    sqlx::query(
        "UPDATE resource_edits SET body=json_set(body,'$.tags',(
        SELECT json_group_array(CASE WHEN j.value=?1 THEN ?2 ELSE j.value END ORDER BY j.key)
        FROM json_each(body,'$.tags') j WHERE j.value!=?1 OR ?2 IS NOT NULL))
        WHERE EXISTS(SELECT 1 FROM json_each(body,'$.tags') j WHERE j.value=?1)",
    )
    .bind(&old)
    .bind(next)
    .execute(conn)
    .await?;
    Ok(())
}
