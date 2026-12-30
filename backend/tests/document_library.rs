//! Upgrade fixtures represent data already saved by the retired standalone library.
mod common;

use axum::http::{StatusCode, header};
use common::{get, owner_token, request, request_full, test_app};
use everme_backend::handlers::document_upgrade::migrate;
use serde_json::json;

#[tokio::test]
async fn upgrade_preserves_private_edits_releases_history_and_colliding_ids() {
    let (app, pool) = test_app().await;
    sqlx::query("UPDATE posts SET slug='document-1' WHERE id=1").execute(&pool).await.unwrap();
    sqlx::query("INSERT INTO retired_library_documents(id,source,revision,published_revision) VALUES (1,'native',2,1),(2,'repository',1,NULL),(3,'native',1,NULL)").execute(&pool).await.unwrap();
    sqlx::query("UPDATE retired_library_documents SET source_ref='docs/development/DOCUMENTS.md' WHERE id=2")
        .execute(&pool)
        .await
        .unwrap();
    for (id, rev, title, body, vis) in [
        (1, 1, "Public title", "Released snapshot", "public"),
        (1, 2, "Working title", "Unpublished edits", "public"),
        (2, 1, "Engineering", "", "private"),
        (3, 1, "Personal", "Private text", "private"),
    ] {
        sqlx::query("INSERT INTO retired_library_document_versions(document_id,revision,title,body,kind,topic,project_id,visibility,action) VALUES(?,?,?,?,'personal','reflection','project-one',?,'save')")
            .bind(id).bind(rev).bind(title).bind(body).bind(vis).execute(&pool).await.unwrap();
    }
    migrate(&pool).await.unwrap();
    migrate(&pool).await.unwrap();
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM posts").fetch_one(&pool).await.unwrap();
    assert_eq!(count, 6);
    let (live, draft): (i64, i64) =
        sqlx::query_as("SELECT post_id,working_copy_id FROM post_document_aliases WHERE document_id=1")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_ne!(live, 1);
    let (status, published) = get(&app, &format!("/api/posts/{live}")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(published["content"], "Released snapshot");
    assert_eq!(get(&app, &format!("/api/posts/{draft}")).await.0, StatusCode::NOT_FOUND);
    let auth = owner_token(true);
    let (_, current) = request(&app, "GET", &format!("/api/admin/posts/{draft}"), None, Some(&auth)).await;
    assert_eq!(current["content"], "Unpublished edits");
    let (status, headers, _) = request_full(&app, "GET", "/api/documents/1", None, None).await;
    assert_eq!(status, StatusCode::TEMPORARY_REDIRECT);
    assert_eq!(headers[header::LOCATION], format!("/api/posts/{live}"));
    assert_eq!(get(&app, "/api/documents/2").await.0, StatusCode::NOT_FOUND);
    let (_, found) =
        request(&app, "GET", "/api/admin/posts?reference=docs/development/DOCUMENTS.md", None, Some(&auth))
            .await;
    assert_eq!(found["total"], 1);
    assert!(found["posts"][0]["content"].as_str().unwrap().contains('#'));
    let (_, by_project) =
        request(&app, "GET", "/api/admin/posts?project=project-one", None, Some(&auth)).await;
    assert_eq!(by_project["total"], 4);
    let (old_write, _) = request(&app, "PUT", "/api/admin/documents/1", Some(json!({})), Some(&auth)).await;
    assert_eq!(old_write, StatusCode::METHOD_NOT_ALLOWED);
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM retired_library_document_versions")
            .fetch_one(&pool)
            .await
            .unwrap(),
        4
    );
}

#[tokio::test]
async fn renaming_or_deleting_a_category_keeps_document_membership_consistent() {
    let (app, pool) = test_app().await;
    let owner = owner_token(true);
    let (_, cat) =
        request(&app, "POST", "/api/admin/categories", Some(json!({"name":"A","slug":"a"})), Some(&owner))
            .await;
    let url = format!("/api/admin/categories/{}", cat["id"]);
    sqlx::query("INSERT INTO posts(title,content,category,status) VALUES('First','data','A','published'),('Second','draft','A','draft')").execute(&pool).await.unwrap();
    sqlx::query("CREATE TRIGGER fail_move BEFORE UPDATE OF category ON posts BEGIN SELECT RAISE(ABORT,'blocked'); END").execute(&pool).await.unwrap();
    assert!(
        !request(&app, "PUT", &url, Some(json!({"name":"B","slug":"b"})), Some(&owner)).await.0.is_success()
    );
    assert_eq!(
        sqlx::query_scalar::<_, String>("SELECT name FROM categories WHERE slug='a'")
            .fetch_one(&pool)
            .await
            .unwrap(),
        "A"
    );
    sqlx::query("DROP TRIGGER fail_move").execute(&pool).await.unwrap();
    assert!(
        request(&app, "PUT", &url, Some(json!({"name":"B","slug":"b"})), Some(&owner)).await.0.is_success()
    );
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM posts WHERE category='B' AND content_revision=2")
            .fetch_one(&pool)
            .await
            .unwrap(),
        2
    );
    sqlx::query("INSERT INTO posts(title,content,category,status) VALUES('Archived','data','B','trashed')")
        .execute(&pool)
        .await
        .unwrap();
    let (_, managed) = request(&app, "GET", "/api/admin/categories", None, Some(&owner)).await;
    let category = managed.as_array().unwrap().iter().find(|c| c["name"] == "B").unwrap();
    assert_eq!(category["post_count"], 2);
    let (_, public) = get(&app, "/api/categories").await;
    assert_eq!(
        public["categories"].as_array().unwrap().iter().find(|c| c["name"] == "B").unwrap()["post_count"],
        1
    );
    assert!(request(&app, "DELETE", &url, None, Some(&owner)).await.0.is_success());
    assert_eq!(
        sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*) FROM posts WHERE category IS NULL AND content_revision=3"
        )
        .fetch_one(&pool)
        .await
        .unwrap(),
        2
    );
    let (status, _) = request(
        &app,
        "POST",
        "/api/admin/posts",
        Some(json!({"title":"Stale","content":"Body","category":"B"})),
        Some(&owner),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}
