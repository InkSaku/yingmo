def register_blueprints(app):
    from app.auth.routes import bp as auth_bp
    from app.posts.routes import bp as posts_bp
    from app.users.routes import bp as users_bp
    from app.search.routes import bp as search_bp
    from app.archive.routes import bp as archive_bp
    from app.categories.routes import bp as categories_bp
    from app.tags.routes import bp as tags_bp
    from app.uploads.routes import bp as uploads_bp
    from app.data.routes import bp as data_bp
    from app.spark.routes import bp as spark_bp
    from app.home_contents import bp as home_contents_bp
    from app.share_preview import bp as share_preview_bp
    from app.fonts import bp as fonts_bp

    for blueprint, prefix in (
        (auth_bp, "/api/v1/auth"),
        (posts_bp, "/api/v1/posts"),
        (users_bp, "/api/v1/users"),
        (search_bp, "/api/v1/search"),
        (archive_bp, "/api/v1/archive"),
        (categories_bp, "/api/v1/categories"),
        (tags_bp, "/api/v1/tags"),
        (uploads_bp, "/api/v1/uploads"),
        (data_bp, "/api/v1/data"),
        (spark_bp, "/api/v1/spark"),
        (home_contents_bp, "/api/v1/home"),
        (fonts_bp, "/api/v1/fonts"),
    ):
        app.register_blueprint(blueprint, url_prefix=prefix)
    app.register_blueprint(share_preview_bp)
