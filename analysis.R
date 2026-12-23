# Analysis for H1a, H1b, H2 and H3 (hypotheses of thesis Chapter 3).
# Input: the sheets "sessions", "trials" and "blocks", each downloaded as CSV (sessions.csv, trials.csv, blocks.csv)
# into the working directory. The sheets "overview", "answers" and "codebook" are for reading only.
# The scoring of the trust scale (item 6 reversed, mean of eight items) is to be stated in Chapter 4 before data collection.
suppressMessages(library(lme4))

s <- read.csv("sessions.csv", check.names = FALSE); d <- read.csv("trials.csv"); b <- read.csv("blocks.csv")
s <- s[toupper(as.character(s$final)) == "TRUE" & !grepl("^selftest-", s$session_id), ]   # finished sessions only
d <- d[d$session_id %in% s$session_id, ]; b <- b[b$session_id %in% s$session_id, ]
cat("Completed sessions:", nrow(s), "\n")
cat("Passed both attention checks:", sum(s$attention_check_ok == 1 & s$attention_q_ok == 1, na.rm = TRUE), "\n")

s$order_c <- s$trace_first - 0.5   # block order, centred: +0.5 panel block first, -0.5 panel block second
s$passed <- s$attention_check_ok == 1 & s$attention_q_ok == 1
d$order_c <- s$order_c[match(d$session_id, s$session_id)]
d$reject <- as.integer(d$decision == "reject")   # d$correct: accepted a supported or rejected a contradicted answer
items <- paste0("trust_", 1:8); b$trust_6 <- 6 - b$trust_6; b$trust <- rowMeans(b[, items])

# logistic mixed model; the random slope is dropped when the fit is singular or fails
fit <- function(y, data, extra = "") {
  f <- function(random) glmer(as.formula(paste(y, "~ trace + order_c", extra, "+", random, "+ (1 | item)")), data = data, family = binomial,
                              control = glmerControl(optimizer = "bobyqa"))
  m <- tryCatch(f("(1 + trace | session_id)"), error = function(e) NULL)
  if (is.null(m) || isSingular(m)) m <- f("(1 | session_id)")
  m
}
report <- function(label, m) {
  co <- summary(m)$coefficients["trace", ]; ci <- co[1] + c(-1.96, 1.96) * co[2]
  cat(sprintf("\n%s\n  odds ratio %.2f, 95%% CI %.2f to %.2f, p = %.4f\n", label, exp(co[1]), exp(ci[1]), exp(ci[2]), co[4]))
}

u <- d[d$supported == 0, ]
report("H1a: source opened (trace against no trace)", fit("opened_any", d))
report("H1b: correct decision (appropriate reliance, all answers)", fit("correct", d))
report("Part of H1b: contradicted answer rejected", fit("reject", u))
report("Part of H1b: supported answer rejected (a negative effect means more correct acceptance)", fit("reject", d[d$supported == 1, ]))
# H1b pools all eight answers, so a general shift towards accepting would cancel out. This model shows whether the effect differs by support.
print(summary(fit("reject", d, "+ supported + trace:supported"))$coefficients)   # exploratory: does the trace effect differ by support
cat("\nShares by condition (0 = no panel, 1 = panel)\n")
print(aggregate(opened_any ~ trace, d, mean)); print(aggregate(correct ~ trace, d, mean)); print(aggregate(reject ~ trace + supported, d, mean))

# one row per participant: difference between the panel block and the other block
wide <- function(x, value) { m <- tapply(x[[value]], list(x$session_id, x$trace), mean); data.frame(session_id = rownames(m), no = m[, "0"], yes = m[, "1"]) }
tr <- wide(b, "trust"); op <- wide(d, "opened_any")
w <- merge(tr, op, by = "session_id", suffixes = c("_trust", "_open"))
w$order_c <- s$order_c[match(w$session_id, s$session_id)]
w$d_trust <- w$yes_trust - w$no_trust; w$d_open <- w$yes_open - w$no_open; w$sum_trust <- w$yes_trust + w$no_trust

cat("\nH3: stated trust after the panel block against the other block\n")
print(t.test(w$yes_trust, w$no_trust, paired = TRUE))
cat("With block order (the intercept is the effect of the panel)\n"); print(summary(lm(I(yes_trust - no_trust) ~ order_c, data = w))$coefficients)

cat("\nH2: difference in source opening on difference in stated trust (slope; H2 expects a negative value)\n")
h2 <- lm(d_open ~ d_trust + order_c, data = w); print(summary(h2)$coefficients); print(confint(h2)["d_trust", ])

# exploratory: within-participant indirect effect of the trace on opening through trust (Montoya and Hayes, 2017)
indirect <- function(x) mean(x$d_trust) * coef(lm(d_open ~ d_trust + I(sum_trust - mean(sum_trust)) + order_c, data = x))[["d_trust"]]
set.seed(1); boot <- replicate(5000, indirect(w[sample(nrow(w), replace = TRUE), ]))
cat(sprintf("\nExploratory indirect effect %.4f, bootstrap 95%% CI %.4f to %.4f\n", indirect(w), quantile(boot, .025, na.rm = TRUE), quantile(boot, .975, na.rm = TRUE)))

# covariates: explored, not hypothesized
d <- merge(d, s[, c("session_id", "habit_check", "ai_use")], by = "session_id")
d$habit <- as.integer(factor(d$habit_check, c("never", "rarely", "sometimes", "often", "always")))
d$use <- as.integer(factor(d$ai_use, c("never", "lt_monthly", "monthly", "weekly", "daily")))
# A restarted question shows the rating page again after the answer may have been seen: that rating is not a pre-task rating.
d$familiarity[d$restarts > 0] <- NA
report("H1a with covariates (familiarity, habit of checking, AI use)", fit("opened_any", d, "+ familiarity + habit + use"))

# first block only, between participants (no carryover)
cat("\nFirst block only, by condition\n"); first <- d[d$block == 1, ]
print(aggregate(opened_any ~ trace, first, mean)); print(aggregate(reject ~ trace + supported, first, mean)); print(aggregate(trust ~ trace, b[b$block == 1, ], mean))

# reliability of the trust scale (Cronbach's alpha) per block, with all eight items and without item 6
alpha <- function(m) { k <- ncol(m); k / (k - 1) * (1 - sum(apply(m, 2, var)) / var(rowSums(m))) }
for (i in 1:2) cat(sprintf("Block %d: alpha %.2f (8 items), %.2f (without item 6)\n", i, alpha(b[b$block == i, items]), alpha(b[b$block == i, setdiff(items, "trust_6")])))

# sensitivity analyses
passed <- s$session_id[which(s$passed)]
report("Sensitivity: H1a, only participants who passed both attention checks", fit("opened_any", d[d$session_id %in% passed, ]))
report("Sensitivity: H1b, only participants who passed both attention checks", fit("correct", d[d$session_id %in% passed, ]))
d$opened_wide <- as.integer(d$opened_any == 1 | (d$n_link_menu > 0 & d$link_away_ms > 0))   # also sources opened from the right-click menu
report("Sensitivity: H1a, counting sources opened from the right-click menu", fit("opened_wide", d))

# open answers for qualitative coding, next to what the log shows for the same person
write.csv(s[, c("session_id", "n_trials_source_opened", "n_link_clicks", "n_panel_expansions", "n_correct", "open_why", "skip_why", "trace_use", "comment")],
          "open_answers_for_coding.csv", row.names = FALSE)
