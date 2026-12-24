/**
 * PlayZone - front-end configuration
 * ---------------------------------------------------------------
 * Loaded BEFORE script.js. It only decides where the server API lives.
 *
 * The path is RELATIVE to the page (frontend/ -> ../backend/api), so it
 * works unchanged on localhost, on a phone that opens the site through the
 * computer's IP address (e.g. http://192.168.1.5/playzone/frontend/), and
 * on any port. Nothing to edit when you test from another device.
 */
window.API_BASE_URL = '../backend/api';
