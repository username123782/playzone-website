# PlayZone - Frontend

HTML + CSS + JavaScript, no build step.

```
frontend/
  index.html          main interface (home, field listing, field details, dashboard, dialogs)
  about.html, contact.html, reset-password.html   static pages
  admin.html          admin panel
  css/                styles.css (main), admin.css
  js/                 config.js (API path), script.js, admin.js, static-pages.js
```

## Run
The frontend talks to the PlayZone backend in `../backend` (relative path set in `js/config.js`),
so keep the `frontend` and `backend` folders side by side and open the site through your web server:
`http://localhost/playzone/frontend/index.html`. From a phone on the same Wi-Fi use
`http://<computer-IP>/playzone/frontend/index.html` - nothing to configure.
See `../backend/README.md` for the database and server set-up.
