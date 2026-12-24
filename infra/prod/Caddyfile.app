# The site itself, imported by Caddyfile (own server) and Caddyfile.shared (a server
# where another proxy already has ports 80 and 443).
(app) {
	encode zstd gzip
	header -Server
	# HTTPS only from now on, for a year, subdomains too (review L2). No
	# "preload": that list is hard to leave, decide it after launch.
	header Strict-Transport-Security "max-age=31536000; includeSubDomains"
	# The bot's internal API is reached only inside the server (S24).
	@internal path /api/internal/*
	respond @internal 404
	# Body limits: 100 MB for screen ads, 32 MB for photo uploads (30 MB,
	# ASSUMPTION #51), 2 MB for everything else. The matchers do not overlap.
	@ads path /api/admin/ads
	request_body @ads {
		max_size 100MB
	}
	@uploads {
		path /api/admin/* /api/cabinet/*
		not path /api/admin/ads
	}
	request_body @uploads {
		max_size 32MB
	}
	@small not path /api/admin/* /api/cabinet/*
	request_body @small {
		max_size 2MB
	}
	# A test server stays out of search engines: ROBOTS_TAG="noindex, nofollow"
	# in .env ("all" = no restriction, the default).
	header X-Robots-Tag "{$ROBOTS_TAG:all}"
	header /screen-sw.js Cache-Control "no-cache"
	reverse_proxy web:3000 {
		# The app reads the visitor's address and host from these two, set here, never passed through.
		# client_ip = the direct peer, or (shared server only) what the trusted outer proxy says.
		header_up X-Real-IP {client_ip}
		header_up X-Forwarded-Host {host}
	}
}
