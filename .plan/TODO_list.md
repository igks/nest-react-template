# TODO list

What this template does not have yet. Each item gets its own detailed plan later.

## Missing

| Missing                         | Matters when                                                                             |
| ------------------------------- | ---------------------------------------------------------------------------------------- |
| Password reset by email         | you have more than a few users; now somebody with server access must do it               |
| Email verification              | anyone may register; someone can use another person's address                            |
| Second login factor             | you hold sensitive data, such as health or payment data                                  |
| Roles and admin pages           | you need administrators                                                                  |
| "Delete my account"             | privacy laws such as the GDPR may apply                                                  |
| Alerts and logs outside the server | the app is important; now you have to look at the logs yourself                       |
| More than one server or API process | you expect heavy traffic; no load test was done                                      |

## More ideas

Suggested by Claude, not decided yet.

| Idea                                   | Matters when                                                                                   |
| -------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Sending email, with a queue and retries | always, before password reset and email verification; both need it                            |
| Change the email address               | users keep their account for years; do it after email verification                             |
| Email about security events            | an account is worth stealing; tells the user about a new login or a changed password           |
| List of active sessions                | users log in on several devices; now they can only log out everywhere                          |
| "Download my data"                     | privacy laws such as the GDPR may apply                                                        |
| Audit log in the database              | there are administrators; shows who changed what, and when                                     |
| Error tracking                         | the app has real users; shows errors on the server and in the browser before somebody reports them |
| Metrics and a load test                | you want to know the limits before adding a second server                                      |
| Background jobs                        | the app has slow or planned work, such as reports or imports                                   |
| File uploads                           | users add pictures or documents; needs size, type and access checks                            |
| More than one language                 | not all users read English                                                                     |
| Automatic test of the backups          | the data is important; a backup that was never restored may not work                           |
| Deployment from CI                     | several people release; now it is done by hand from one computer                               |
| Independent security test              | you hold sensitive data; the review so far is a self-assessment                                |
