# Nightly encrypted backups (Stage 7 D; S17, S25): pg_dump + the media files,
# encrypted with age to a public key. The private key never lives on the server.
FROM postgres:16-alpine
RUN apk add --no-cache age tzdata
COPY backup.sh restore-check.sh loop.sh /usr/local/bin/
RUN chmod 755 /usr/local/bin/backup.sh /usr/local/bin/restore-check.sh /usr/local/bin/loop.sh
CMD ["loop.sh"]
