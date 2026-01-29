"use strict";
const path = require("path");

const express = require("express");
const csp = require("helmet-csp");

const { middleware: cache } = require("./cache");
const { getMeta } = require("./list");
const { formatUrl, allMiddleware, requireWithFallback } = require("./utils");
const userInfo = require("./routes/userInfo");
const pages = require("./routes/pages");
const categories = require("./routes/categories");
const playlists = require("./routes/playlists");
const userContent = require("./routes/userContent");
const readingHistory = require("./routes/readingHistory");
const redirects = require("./routes/redirects");
const errorPages = require("./routes/errors");

const userAuth = requireWithFallback("userAuth");
const customCsp = requireWithFallback("csp");

const app = express();

const { preload, postload } = allMiddleware;

// The trust proxy flag tells the app to use https for links
if ((process.env.TRUST_PROXY || "").toUpperCase() === "TRUE") {
  app.enable("trust proxy");
}

app.set("view engine", "ejs");
app.set("views", [
  path.join(__dirname, "../custom/layouts"),
  path.join(__dirname, "../layouts"),
]);

app.get(formatUrl("/healthcheck"), (req, res) => {
  res.send("OK");
});

app.use(csp({ directives: customCsp }));

// [FIX 1] Preload MUST run first (Initializes Session & req.user)
preload.forEach((middleware) => app.use(middleware));

// [FIX 2] Auth Routes run second
app.use(formatUrl("/"), userAuth);
app.use(formatUrl("/"), userInfo);

app.use((req, res, next) => {
  if (req.user) {
    // 1. Log the ACTUAL structure so we can see it in the terminal
    console.log("FULL USER OBJECT:", JSON.stringify(req.user, null, 2));

    // If req.user.email is missing, try to find it in standard places
    if (!req.user.email) {
      if (req.user.emails && req.user.emails.length > 0) {
        req.user.email = req.user.emails[0].value;
      } else if (req.user.id) {
        req.user.email = `User ${req.user.id}`; // Fallback so button becomes Red
      }
    }

    res.locals.userInfo = req.user;
  }
  next();
});

// [FIX 4] Static Assets (Only defined once)
app.use(
  formatUrl("/assets"),
  express.static(path.join(__dirname, "../public")),
);

// strip trailing slashes from URLs
app.get(/(.+)\/$/, (req, res, next) => {
  res.redirect(req.params[0]);
});

app.get(formatUrl("/view-on-site/:docId"), (req, res, next) => {
  const { docId } = req.params;
  const doc = getMeta(docId);
  if (!doc) return next(Error("Not found"));
  res.redirect(doc.path);
});

// main pages
app.use(readingHistory.middleware);

// don't cache pages client-side
app.use((req, res, next) => {
  res.set("Cache-Control", "no-cache");
  next();
});

// treat requests ending in .json as application/json
app.use((req, res, next) => {
  if (req.path.endsWith(".json")) {
    req.headers.accept = "application/json";
    req.url = req.baseUrl + req.path.slice(0, -5);
  }
  next();
});

app.use(formatUrl("/"), pages);
app.use(formatUrl("/"), cache);

// category pages
app.use(formatUrl("/"), categories);
app.use(formatUrl("/"), playlists);

// User Content router
app.use(formatUrl("/"), userContent);

postload.forEach((middleware) => app.use(middleware));

// redirects
app.use(formatUrl("/"), redirects);

// error handler
app.use(formatUrl("/"), errorPages);

if (require.main === module) {
  app.listen(parseInt(process.env.PORT || "3000", 10));
}

module.exports = app;
