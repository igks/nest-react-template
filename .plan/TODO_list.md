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

| Missing                             | Status                                                   | Matters when                                                                                                                       |
| ----------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Password reset by email             | Done 2026-12-29: [plan](PLAN_password-reset-by-email.md) | you have more than a few users; without mail, somebody with server access must do it                                               |
| Email verification                  | In progress: [plan](PLAN_email-verification.md)          | anyone may register; someone can use another person's address. It can use the mail code and the kind of link of the password reset |
| Second login factor                 | Pending                                                  | you hold sensitive data, such as health or payment data                                                                            |
| Roles and admin pages               | Pending                                                  | you need administrators                                                                                                            |
| "Delete my account"                 | Pending                                                  | privacy laws such as the GDPR may apply                                                                                            |
| Alerts and logs outside the server  | Pending                                                  | the app is important; now you have to look at the logs yourself                                                                    |
| More than one server or API process | Pending                                                  | you expect heavy traffic; no load test was done                                                                                    |

## More ideas

Suggested by Claude, not decided yet.

| Idea                          | Status  | Matters when                                                                                                                                                                 |
| ----------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Queue for mails that can wait | Pending | the app sends mails that are not urgent, such as news or reports; urgent ones, such as the reset link, already go out at once                                                |
| Change the email address      | Pending | users keep their account for years; do it after email verification                                                                                                           |
| Email about security events   | Pending | an account is worth stealing; tells the user about a new login or a password changed on the page. The mail after a reset link exists already, and this can use the same code |
| Bounces and spam complaints   | Pending | many mails do not arrive; needs a public webhook. Until then they are only in the logs of Resend, for 30 days                                                                |
| Second mail provider          | Pending | users cannot wait when Resend fails; needs two accounts and more code. Now the user can ask again                                                                            |
| HTML mails                    | Pending | mails should have a design; plain text is safer and enough for a link                                                                                                        |
| List of active sessions       | Pending | users log in on several devices; now they can only log out everywhere                                                                                                        |
| "Download my data"            | Pending | privacy laws such as the GDPR may apply                                                                                                                                      |
| Audit log in the database     | Pending | there are administrators; shows who changed what, and when                                                                                                                   |
| Error tracking                | Pending | the app has real users; shows errors on the server and in the browser before somebody reports them                                                                           |
| Metrics and a load test       | Pending | you want to know the limits before adding a second server                                                                                                                    |
| Background jobs               | Pending | the app has slow or planned work, such as reports or imports                                                                                                                 |
| File uploads                  | Pending | users add pictures or documents; needs size, type and access checks                                                                                                          |
| More than one language        | Pending | not all users read English                                                                                                                                                   |
| Automatic test of the backups | Pending | the data is important; a backup that was never restored may not work                                                                                                         |
| Deployment from CI            | Pending | several people release; now it is done by hand from one computer                                                                                                             |
| Independent security test     | Pending | you hold sensitive data; the review so far is a self-assessment                                                                                                              |
