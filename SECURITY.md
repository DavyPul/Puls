# Security and privacy reports

Use **Security → Report a vulnerability** if the repository offers private reporting.
If unavailable, open an issue asking the maintainer to enable private reporting.
Keep that request free of sensitive details. Never disclose a secret or a working
private URL in a report, patch, screenshot or public issue.

Describe the affected revision, impact and expected behavior privately. Use a
fresh instance and invented inputs. Include a proposed regression test if possible.
Do not test another person's account or deployment.

If credentials were exposed, revoke them with the issuer promptly. Disable any
affected shared link and restrict the deployment. Review copies, build logs,
artifacts and history. Removing text in a later commit leaves earlier copies.
For a storage key incident, protect the backups, plan migration with the current
key in a trusted environment and regenerate the key. Blind replacement can
make the stored data unreadable.
