require("dotenv").config();
require("./routes/asyncErrors");   // one page with an error must not stop the server
const createError = require("http-errors");
const express = require("express");
const path = require("path");
const cookieParser = require("cookie-parser");
const logger = require("morgan");
const expressSession = require("express-session");
const passport = require("passport");
const flash = require("connect-flash");

// Routers
const indexRouter = require("./routes/index");
const User = require("./routes/users");
const connectDB = require("./config/db"); // point to db.js
connectDB(); // call the function to connect



// Initialize app
const app = express();



// view engine setup
app.set("views", path.join(__dirname, "views"));
app.set("view engine", "ejs");

app.use(flash());

const sessionParser = expressSession({
  resave: false,
  saveUninitialized: false,
  // Without a SESSION_SECRET in .env a new random one is used, so everyone logs in again after a restart
  secret: process.env.SESSION_SECRET || require("crypto").randomBytes(32).toString("hex"),
  cookie: { httpOnly: true, sameSite: "lax" },
});
app.use(sessionParser);
app.set("sessionParser", sessionParser);   // bin/www uses it so only logged-in people get live messages

app.use(passport.initialize());
app.use(passport.session());

passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

app.use(logger("dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));
// Browsers also ask for /favicon.ico on their own: answer with the TT logo
app.get("/favicon.ico", (req, res) => res.sendFile(path.join(__dirname, "public", "images", "tt-favicon.png"), { maxAge: "7d" }));

app.use("/", indexRouter);

// catch 404 and forward to error handler
app.use(function (req, res, next) {
  next(createError(404));
});

// error handler
app.use(function (err, req, res, next) {
  const status = err.status || (err.name === "CastError" ? 404 : 500);
  if (status >= 500) console.error(req.method, req.originalUrl, err);   // the details stay in the server log
  if (res.headersSent) return next(err);
  res.status(status).render("error", { status });
});

module.exports = app;
