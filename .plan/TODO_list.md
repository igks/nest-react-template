# TODO list

What this template does not have yet. Each item gets its own detailed plan later.

## Status

| Status      | Meaning                                       |
| ----------- | --------------------------------------------- |
| Pending     | not started, no plan yet                      |
| Planned     | has a plan, linked in the row; not started    |
| In progress | at least one task of the plan has started     |
| Done        | implemented; add the date                     |
| Rejected    | will not be done; add the date and the reason |

Rows stay in the list when they are done or rejected.

## Missing

| Missing                             | Status                                                   | Matters when                                                                                                                                                            |
| ----------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Password reset by email             | Done 2026-12-29: [plan](PLAN_password-reset-by-email.md) | you have more than a few users; without mail, somebody with server access must do it                                                                                    |
| Email verification                  | Done 2026-12-29: [plan](PLAN_email-verification.md)      | anyone may register; without it, someone can use another person's address                                                                                               |
| Second login factor                 | Pending                                                  | you hold sensitive data, such as health or payment data                                                                                                                 |
| Roles and admin pages (RBAC)        | Pending                                                  | you need administrators; includes roles and permissions per endpoint, and a page to manage users                                                                        |
| Seeder for the first admin          | Pending                                                  | a new server has no administrator yet; needs roles                                                                                                                      |
| Layout with top and side navbar     | Pending                                                  | the app has more than a few pages; replaces the current layout, with the menu at the side                                                                               |
| Reusable table                      | Pending                                                  | several pages show lists, such as the page to manage users                                                                                                              |
| Reusable modal to confirm actions   | Pending                                                  | an action cannot be undone, such as deleting a user                                                                                                                     |
| 403 page                            | Pending                                                  | there are roles; tells users that they may not open a page                                                                                                              |
| "Delete my account"                 | Pending                                                  | privacy laws such as the GDPR may apply; must delete the uploaded files on the disk too, and say how long backups keep them                                             |
| Alerts and logs outside the server  | Pending                                                  | the app is important; now you have to look at the logs yourself                                                                                                         |
| More than one server or API process | Pending                                                  | you expect heavy traffic; no load test was done                                                                                                                         |
| File upload and download            | Done 2026-12-29: [plan](PLAN_file-upload-download.md)    | users add pictures or documents, and get them back; needs checks of size, type and access, for downloads too, and a place outside the app folder that is in the backups |

## More ideas

Suggested by Claude, not decided yet.

| Idea                          | Status  | Matters when                                                                                                                                                                 |
| ----------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Queue for mails that can wait | Pending | the app sends mails that are not urgent, such as news or reports; urgent ones, such as the reset link, already go out at once                                                |
| Change the email address      | Pending | users keep their account for years; it can use the same kind of link as email verification                                                                                   |
| Email about security events   | Pending | an account is worth stealing; tells the user about a new login or a password changed on the page. The mail after a reset link exists already, and this can use the same code |
| Bounces and spam complaints   | Pending | many mails do not arrive; needs a public webhook. Until then they are only in the logs of Resend, for 30 days                                                                |
| Second mail provider          | Pending | users cannot wait when Resend fails; needs two accounts and more code. Now the user can ask again                                                                            |
| HTML mails                    | Pending | mails should have a design; plain text is safer and enough for a link                                                                                                        |
| CAPTCHA for the registration  | Pending | somebody misuses the registration page to send mails; most services need another site in the Content-Security-Policy                                                         |
| Only certain mail domains     | Pending | the app is for one company; only addresses at its domain may register                                                                                                        |
| Invite users by mail          | Pending | registration is closed; can use the links and the page of email verification, and needs somebody with the right to invite                                                    |
| List of active sessions       | Pending | users log in on several devices; now they can only log out everywhere                                                                                                        |
| "Download my data"            | Pending | privacy laws such as the GDPR may apply; includes the uploaded files                                                                                                         |
| Audit log in the database     | Pending | there are administrators; shows who changed what, and when                                                                                                                   |
| Error tracking                | Pending | the app has real users; shows errors on the server and in the browser before somebody reports them                                                                           |
| Metrics and a load test       | Pending | you want to know the limits before adding a second server                                                                                                                    |
| Background jobs               | Pending | the app has slow or planned work, such as reports or imports                                                                                                                 |
| More than one language        | Pending | not all users read English                                                                                                                                                   |
| Automatic test of the backups | Pending | the data is important; a backup that was never restored may not work                                                                                                         |
| Deployment from CI            | Pending | several people release; now it is done by hand from one computer                                                                                                             |
| Independent security test     | Pending | you hold sensitive data; the review so far is a self-assessment                                                                                                              |
| Previews of files             | Pending | users look for pictures by sight; needs `img-src blob:` in the Content-Security-Policy, or smaller pictures that the server makes                                            |
| Object storage (S3)           | Pending | the disk of the server is too small, or there is more than one server; needs an account, and downloads then work differently                                                 |
