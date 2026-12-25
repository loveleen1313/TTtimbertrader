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
const crypto = require("crypto");
const SessionStore = require("./routes/sessionStore");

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

app.use(logger("dev"));
app.use(express.static(path.join(__dirname, "public")));   // pictures and styles first: they need no login check
// Browsers also ask for /favicon.ico on their own: answer with the TT logo
app.get("/favicon.ico", (req, res) => res.sendFile(path.join(__dirname, "public", "images", "tt-favicon.png"), { maxAge: "7d" }));
// Which code is running, and does the database answer: asked by scripts/aws-update.sh after a restart
const version = (() => { try { return require("child_process").execFileSync("git", ["rev-parse", "--short=12", "HEAD"], { cwd: __dirname, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch (e) { return ""; } })();
app.get("/version", async (req, res) => {
  const db = await Promise.race([User.findOne().select("_id").lean().then(() => true, () => false), new Promise(ok => setTimeout(ok, 8000, false).unref())]);
  res.set("Cache-Control", "no-store").status(db ? 200 : 503).json({ version, db });
});

app.use(flash());

const sessionParser = expressSession({
  name: process.env.TT_PRACTICE ? "practice.sid" : "connect.sid",   // practice copy on the same computer: its own login
  resave: false,
  saveUninitialized: false,
  store: new SessionStore(),   // in the database: a restart does not log anyone out
  // Without a SESSION_SECRET in .env one is made from the database address, so it stays the same after a restart
  secret: process.env.SESSION_SECRET || crypto.createHmac("sha256", String(process.env.MONGO_URI || crypto.randomBytes(32))).update("tt login").digest("hex"),
  cookie: { httpOnly: true, sameSite: "lax" },
});
app.use(sessionParser);
app.set("sessionParser", sessionParser);   // bin/www uses it so only logged-in people get live messages

app.use(passport.initialize());
app.use(passport.session());

passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

if (process.env.TT_PRACTICE) require("./routes/practiceMode")(app);   // practice copy only (scripts/practice.js)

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
