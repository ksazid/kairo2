# Workspace access and account controls

Kairo supports Owner and Member. Both can work in their Brands, review content, and publish approved content to connected destinations. Team changes, Brand creation/deletion, connector management, workspace summary export, and empty-workspace deletion require an owner. Internal operational controls are owner-only. Invitation codes grant Member, never Owner; an owner can promote afterwards. A workspace must retain an active owner.

Owners create, privately share, and revoke 72-hour, single-use codes. Kairo does **not** email them. It stores only the token hash and binds acceptance to an exact normalized email verified by the signed-in identity provider. The API validates the access token first; if needed it asks the same configured issuer's official UserInfo endpoint and requires the same subject and an explicit `email_verified: true`. Missing verification does not grant access. See [Auth0 UserInfo guidance](https://support.auth0.com/center/s/article/troubleshooting-issues-with-utilizing-the-userinfo-endpoint).

The owner-only downloadable workspace summary covers Brand names/identifiers/timestamps and active role counts, not drafts, tenant-wide personal data, connection credentials, or account deletion. Empty-workspace removal requires the exact name and refuses a workspace with Brands, other active members, or unexpired invitations. This release intentionally does not delete data-bearing workspaces or provider accounts. Password and MFA remain managed by the identity provider.

Personal notification settings affect the Kairo notification menu only; they do not send email or alter queued jobs. Alerts for a passed review and a required reconnection link to the relevant draft or channel settings. Original publishing records remain available elsewhere.

Use isolated accounts and fixture IDs for invitation, role, export and deletion QA. Do not execute production invitation or deletion operations just to prove the release.
