.DEFAULT_GOAL := help
COMPOSE := docker compose
# Reuse the running app container when there is one, otherwise start a throwaway one.
# Both paths go through dev-entrypoint.sh, so node_modules is re-synced if the lockfile changed.
# Targets that need the database (`test`, `db-*`) depend on `postgres-up`, which starts postgres
# and waits until it is healthy, so neither path needs `make up` first.
# Only the long-running `app` service container from THIS checkout counts: `compose ps` also lists
# one-off `run` containers (e.g. another agent's test run from a git worktree using the same project
# name), and exec-ing into one of those runs the wrong code and dies with it (exit 137).
# The production and stage stacks run from this same folder (same working_dir label) and also have a service called
# `app`, so the DEV compose project name is part of the filter: a running prod app must never be mistaken for the dev app.
DEV_PROJECT = $(or $(COMPOSE_PROJECT_NAME),$(notdir $(CURDIR)))
APP_UP = $(shell docker ps -q --filter status=running --filter label=com.docker.compose.service=app \
	--filter label=com.docker.compose.oneoff=False \
	--filter "label=com.docker.compose.project=$(DEV_PROJECT)" \
	--filter "label=com.docker.compose.project.working_dir=$(CURDIR)" 2>/dev/null)
RUN = $(if $(APP_UP),$(COMPOSE) exec -T app dev-entrypoint.sh,$(COMPOSE) run --rm --no-deps app)

.PHONY: help postgres-up up down logs sh test test-unit e2e e2e-init e2e-down lint typecheck check validate ai-eval-estimate ai-eval ai-eval-doc db-generate db-migrate db-studio db-reset clean-cache audio prod prod-init prod-check prod-build prod-up prod-down prod-logs prod-status prod-migrate prod-backup prod-backup-verify prod-backup-auto-install prod-backup-auto-uninstall prod-backup-auto-status prod-backup-auto-run prod-restore prod-update stage-init stage-down user-owner user-password user-list user-add user-remove prod-user-owner prod-user-password prod-user-list prod-user-add prod-user-remove

help: ## List targets
	@grep -E '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-14s %s\n", $$1, $$2}'

postgres-up:
	$(COMPOSE) up -d --wait postgres

up: postgres-up ## Start app (dev, hot reload) + postgres at http://localhost:3000
	$(COMPOSE) run --rm --no-deps app pnpm db:ensure
	$(COMPOSE) up -d --build --wait app

down: ## Stop and remove containers (volumes are kept)
	$(COMPOSE) --profile e2e down

logs: ## Follow app logs
	$(COMPOSE) logs -f app

sh: ## Shell inside the app container
	$(COMPOSE) run --rm app sh

test: postgres-up ## Unit + component + integration tests (Vitest, real Postgres)
	$(RUN) pnpm test

test-unit: ## Unit + component tests only (no database needed)
	$(RUN) pnpm test:unit

# E2E runs against a PRODUCTION build of the app (the real image, as the throwaway project ezh_e2e with its own
# database english_zero_to_hero_e2e, started and removed by this target), never against the dev server: Fast Refresh and
# on-demand compilation are dev-only behaviour that has no place in a test of what the learner gets. The database is new
# every run, so the lesson test always starts from a clean learner (day 1, streak 0) and the dev database is never touched.
# E2E_BUILD=0: do not build the image (CI loads ezh-e2e-app:latest from its layer cache first).
E2E_BUILD ?= 1
E2E_LOG ?= e2e-server.log
E2E_PROD = $(MAKE) --no-print-directory PROD_ENV=.env.e2e PROD_PROJECT=ezh_e2e
# The throwaway owner of the e2e stack (login PR 4): created with a pipe after prod-up (scripts/prod/users.sh allows a pipe
# only for the ci and e2e projects, and the program only for a database ending in _e2e); smoke and the Playwright global
# setup sign in with it (e2e/helpers/auth.ts holds the same two values, e2e/helpers/auth.test.ts keeps them equal).
E2E_OWNER_NAME = e2e-owner
E2E_OWNER_PASSWORD = throwaway-e2e-pass-4821
# Two throwaway learners (login PR 6: two people on one phone, e2e/two-learners.spec.ts), added after the owner with
# prod-user-add and the same pipe; e2e/helpers/auth.ts E2E_LEARNERS holds the same values (e2e/helpers/auth.test.ts).
E2E_LEARNER_A_NAME = e2e-learner-a
E2E_LEARNER_A_PASSWORD = throwaway-e2e-a-5307
E2E_LEARNER_B_NAME = e2e-learner-b
E2E_LEARNER_B_PASSWORD = throwaway-e2e-b-6618
# A third, whose session the specs end server-side (offline.spec.ts scene (2), signed-out.spec.ts: the signed-out bar).
E2E_LEARNER_C_NAME = e2e-learner-c
E2E_LEARNER_C_PASSWORD = throwaway-e2e-c-7742

e2e-init: ## Create .env.e2e (own password, database english_zero_to_hero_e2e, port 3196)
	@$(MAKE) --no-print-directory prod-init PROD_ENV=.env.e2e PROD_PROJECT=ezh_e2e
	@sed -i -e 's/^POSTGRES_DB=.*/POSTGRES_DB=english_zero_to_hero_e2e/' -e 's/^APP_PORT=.*/APP_PORT=3196/' .env.e2e

e2e-down: ## Remove the E2E stack AND its volume (only ever the project ezh_e2e)
	$(COMPOSE) -p ezh_e2e -f docker-compose.prod.yml -f docker-compose.e2e-prod.yml --env-file .env.e2e down -v --remove-orphans
	@rm -f backups-e2e/*.dump backups-e2e/*.partial backups-e2e/*.unverified backups-e2e/*.verify-failed; rmdir backups-e2e 2>/dev/null || true

e2e: e2e-init ## Playwright E2E at 360px against a production build, in a throwaway stack (see above)
	mkdir -p e2e-artifacts
	$(COMPOSE) run --rm --no-deps app true
	-@$(MAKE) --no-print-directory e2e-down
	@if [ '$(E2E_BUILD)' = 1 ]; then $(E2E_PROD) prod-build; fi
	$(E2E_PROD) prod-up
	printf '%s\n%s\n%s\n' '$(E2E_OWNER_NAME)' '$(E2E_OWNER_PASSWORD)' '$(E2E_OWNER_PASSWORD)' | $(E2E_PROD) prod-user-owner
	printf '%s\n%s\n%s\n' '$(E2E_LEARNER_A_NAME)' '$(E2E_LEARNER_A_PASSWORD)' '$(E2E_LEARNER_A_PASSWORD)' | $(E2E_PROD) prod-user-add
	printf '%s\n%s\n%s\n' '$(E2E_LEARNER_B_NAME)' '$(E2E_LEARNER_B_PASSWORD)' '$(E2E_LEARNER_B_PASSWORD)' | $(E2E_PROD) prod-user-add
	printf '%s\n%s\n%s\n' '$(E2E_LEARNER_C_NAME)' '$(E2E_LEARNER_C_PASSWORD)' '$(E2E_LEARNER_C_PASSWORD)' | $(E2E_PROD) prod-user-add
	SMOKE_LOGIN=1 SMOKE_NAME='$(E2E_OWNER_NAME)' SMOKE_PASSWORD='$(E2E_OWNER_PASSWORD)' sh scripts/prod/smoke.sh http://127.0.0.1:3196
	@status=0; \
	E2E_BASE_URL=http://127.0.0.1:3196 \
	E2E_DATABASE_URL="postgres://$$(sh scripts/prod/env-get.sh .env.e2e POSTGRES_USER ezh):$$(sh scripts/prod/env-get.sh .env.e2e POSTGRES_PASSWORD)@127.0.0.1:5439/english_zero_to_hero_e2e" \
	  $(COMPOSE) --profile e2e run --rm e2e || status=$$?; \
	if [ $$status -ne 0 ]; then $(COMPOSE) -p ezh_e2e -f docker-compose.prod.yml -f docker-compose.e2e-prod.yml --env-file .env.e2e logs --no-color > '$(E2E_LOG)' 2>&1 || true; echo "server log of the failed run: $(E2E_LOG)"; fi; \
	$(MAKE) --no-print-directory e2e-down; \
	exit $$status

lint: ## ESLint
	$(RUN) pnpm lint

typecheck: ## tsc --noEmit
	$(RUN) pnpm typecheck

check: lint typecheck test validate ## lint + typecheck + test + content validation

# For agents working in a git worktree: same compose project (so same postgres/volumes) but a throwaway container with
# its own anonymous /app/.next volume, so generated types from another checkout cannot break tsc. No database needed.
worktree-check: ## lint + typecheck + unit tests in a one-off container (use this in git worktrees, not `check`)
	$(COMPOSE) -p english_zero_to_hero run --rm --no-deps -T -v /app/.next app sh -c "pnpm lint && pnpm typecheck && pnpm test:unit"

# The model-choice eval of the AI writing check (docs/AI_EVAL.md, docs/plans/ai-plan.md 4.2).
# ai-eval-estimate sends nothing and needs no key. ai-eval SPENDS the owner's money: only after the owner approved the
# estimate in writing, and it refuses without CONFIRM=spend. Optional: MODELS=a,b JUDGE=1 JUDGE_MODEL=m CONCURRENCY=n MAX_CALLS=n
ai-eval-estimate: ## Maximum cost of the AI model eval (no network, nothing sent; MODELS=... JUDGE_MODEL=... optional)
	$(RUN) env MODELS='$(MODELS)' JUDGE_MODEL='$(JUDGE_MODEL)' pnpm ai:eval estimate

ai-eval: ## SPENDS MONEY: run the AI model eval (needs CONFIRM=spend MODELS=...; owner approval first)
	$(RUN) env CONFIRM='$(CONFIRM)' MODELS='$(MODELS)' JUDGE='$(JUDGE)' JUDGE_MODEL='$(JUDGE_MODEL)' CONCURRENCY='$(CONCURRENCY)' MAX_CALLS='$(MAX_CALLS)' pnpm ai:eval run

ai-eval-doc: ## Regenerate docs/AI_EVAL.md from evals/writing/results (no network)
	$(RUN) pnpm ai:eval doc

validate: ## Validate everything under content/ (schema + cross-file rules); also writes .content-validate-summary.md for the CI job summary
	@rm -f .content-validate-summary.md
	$(RUN) sh -c 'CONTENT_VALIDATE_SUMMARY=/app/.content-validate-summary.md pnpm content:validate'

db-generate: ## Generate a SQL migration from src/db/schema.ts
	$(RUN) pnpm db:generate

db-migrate: postgres-up ## Create the dev database if missing, apply pending migrations
	$(RUN) pnpm db:migrate

db-studio: postgres-up ## Drizzle Studio at https://local.drizzle.studio (port 4983, localhost only)
	$(COMPOSE) run --rm --no-deps -p 127.0.0.1:4983:4983 app dev-entrypoint.sh pnpm db:studio

clean-cache: ## Empty the Next.js dev cache (.next). Use after moving/renaming files under src/app if the browser reloads in a loop
	$(COMPOSE) stop app
	$(COMPOSE) run --rm --no-deps -T app sh -c 'rm -rf /app/.next/* /app/.next/.[!.]* 2>/dev/null; true'

db-reset: ## DEV ONLY: drop + recreate the *_dev database, then migrate (needs CONFIRM=<database name>)
	@# guard first, before postgres is even started; the script refuses any database not ending in _dev
	$(RUN) env CONFIRM='$(CONFIRM)' pnpm db:reset --check
	@$(MAKE) --no-print-directory postgres-up
	$(RUN) env CONFIRM='$(CONFIRM)' pnpm db:reset

# The owner's account commands (docs/plans/login-plan.md C, docs/DEPLOYMENT.md). A throwaway app container that gets THIS
# terminal (no -T, and not $(RUN), which is `exec -T` when the app is up): the password is typed hidden on the terminal and
# never passed as an argument, an environment variable or a file. Production: prod-user-* below.
user-owner: postgres-up ## Dev: set the owner's login name and password (asks on the terminal; run again to rename / change it)
	$(COMPOSE) run --rm --no-deps app pnpm tsx scripts/users.ts owner

user-password: postgres-up ## Dev: a new password for a learner (asks on the terminal); signs them out everywhere
	$(COMPOSE) run --rm --no-deps app pnpm tsx scripts/users.ts password

user-list: postgres-up ## Dev: list the accounts (names, owner, password set, sessions, last seen; never a hash)
	$(COMPOSE) run --rm --no-deps app pnpm tsx scripts/users.ts list

user-add: postgres-up ## Dev: add a learner (asks the name and password on the terminal; the learner may type the password)
	$(COMPOSE) run --rm --no-deps app pnpm tsx scripts/users.ts add

user-remove: postgres-up ## Dev: remove a learner and ALL their data (shows what goes, asks for the name typed out; cannot be undone)
	$(COMPOSE) run --rm --no-deps app pnpm tsx scripts/users.ts remove

# Not implemented yet: fail loudly instead of faking success.
audio:       ; @echo "make $@: not implemented yet (PR 7: audio-tts)" >&2; exit 1

# ---- Production (the real app on this machine; see docs/DEPLOYMENT.md) --------------------------------------------
# A separate compose file and project (ezh_prod) with its own database volume: it never shares anything with the
# dev stack above and can run at the same time (dev: 127.0.0.1:3000, prod: 127.0.0.1:3100).
# To try things WITHOUT touching real data use the stage-* targets at the end (project ezh_stage, database
# english_zero_to_hero_stage, port 3190, file .env.stage): make stage-init stage-build stage-up ... stage-down.
# RULE: no target ever passes -v / --volumes to the production project. The only command that removes a volume is
# stage-down, which names the project ezh_stage itself (scripts/prod/prod-scripts.test.ts enforces this).
PROD_ENV ?= .env.prod
PROD_PROJECT ?= ezh_prod
# The image tag and the backup folder come from the project name, so the stage stack can never replace the image that the
# next prod-up runs, nor prune the real backups: ezh_prod -> ezh-prod-app:latest + backups/, ezh_stage -> ezh-stage-app:latest + backups-stage/
PROD_IMAGE = ezh-$(subst _,-,$(patsubst ezh_%,%,$(PROD_PROJECT)))-app:latest
PROD_BACKUPS = backups$(if $(filter ezh_prod,$(PROD_PROJECT)),,-$(patsubst ezh_%,%,$(PROD_PROJECT)))
# Each project gets its own /24 (so the gateway the published port arrives from is known, see docker-compose.prod.yml):
# prod 172.30.10, stage 172.30.20, ci 172.30.30, any other project name a prefix derived from the name.
PROD_NET_PREFIX = $(if $(filter ezh_prod,$(PROD_PROJECT)),172.30.10,$(if $(filter ezh_stage,$(PROD_PROJECT)),172.30.20,$(if $(filter ezh_ci,$(PROD_PROJECT)),172.30.30,172.30.$(shell echo $$((40 + $$(printf %s '$(PROD_PROJECT)' | cksum | cut -d' ' -f1) % 200))))))
# the E2E project (make e2e) also publishes its postgres on loopback (docker-compose.e2e-prod.yml); no other project gets that
PROD_FILES = -f docker-compose.prod.yml$(if $(filter ezh_e2e,$(PROD_PROJECT)), -f docker-compose.e2e-prod.yml)
PROD := env PROD_IMAGE=$(PROD_IMAGE) PROD_NET_PREFIX=$(PROD_NET_PREFIX) $(COMPOSE) -p $(PROD_PROJECT) $(PROD_FILES) --env-file $(PROD_ENV)
# every value is read by the same parser the scripts use: scripts/prod/env-get.sh
prod_var = $(shell sh scripts/prod/env-get.sh '$(PROD_ENV)' $(1) '$(2)')
PROD_DB = $(call prod_var,POSTGRES_DB,english_zero_to_hero)
PROD_USER = $(call prod_var,POSTGRES_USER,ezh)
PROD_PORT = $(call prod_var,APP_PORT,3100)
PROD_BIND = $(call prod_var,APP_BIND,127.0.0.1)
PROD_KEEP = $(call prod_var,BACKUP_KEEP,14)
PROD_ALLOWED = $(call prod_var,ALLOWED_IPS,)
PROD_KEEP_AUTO = $(call prod_var,BACKUP_KEEP_AUTO,14)
# automatic daily backup (docs/DEPLOYMENT.md): own log/state files under the git-ignored data/ (prod: backup-auto.*, stage: backup-auto-stage.*)
PROD_AUTO_TAG = $(if $(filter ezh_prod,$(PROD_PROJECT)),,-$(patsubst ezh_%,%,$(PROD_PROJECT)))
PROD_AUTO_ENV = KEEP_AUTO='$(PROD_KEEP_AUTO)' STATE_FILE=data/backup-auto$(PROD_AUTO_TAG).state LOG_FILE=data/backup-auto$(PROD_AUTO_TAG).log UNIT=ezh-$(patsubst ezh_%,%,$(PROD_PROJECT))-backup
# prod-up / prod-down take an automatic backup when the newest one is old; only for the real app by default (stage: make stage-up AUTO_ON_UP=1)
AUTO_ON_UP ?= $(if $(filter ezh_prod,$(PROD_PROJECT)),1,0)
# The hook (scripts/prod/auto-backup-hook.sh) stops that backup after this many seconds, says so, and never fails the target.
# It is a script, not `timeout ... sh auto-backup.sh` here: under a bare `timeout` the backup hung on a terminal (docs/FINDINGS.md).
AUTO_BACKUP_TIMEOUT ?= 300
PROD_SCRIPT_ENV = COMPOSE_CMD='$(PROD)' DB_NAME='$(PROD_DB)' DB_USER='$(PROD_USER)' BACKUP_DIR=$(PROD_BACKUPS) APP_BIND='$(PROD_BIND)' APP_PORT='$(PROD_PORT)' KEEP='$(PROD_KEEP)' MAKE_PREFIX='$(patsubst ezh_%,%,$(PROD_PROJECT))'

prod: prod-init prod-build prod-up ## Production, one command: create .env.prod if missing, build the image, start it

prod-init: ## Create .env.prod with a random database password (never overwrites an existing file)
	@if [ -e '$(PROD_ENV)' ]; then echo "$(PROD_ENV) already exists, leaving it alone"; else \
	  pw=$$(head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32); \
	  ( umask 077; sed "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$$pw/" .env.prod.example > '$(PROD_ENV)' ) \
	  && echo "created $(PROD_ENV) with a random database password"; fi

prod-check:
	@sh scripts/prod/check-env.sh '$(PROD_ENV)'

prod-build: prod-check ## Build the production image (run after git pull)
	$(PROD) build

# Before migrations can change the real data, a backup labelled -pre-update is taken when the image has a migration the
# database lacks (scripts/prod/pre-update.sh). SKIP=1 turns that off (prod-update has already taken one).
prod-up: prod-check ## Start production (backup if migrations are pending, then migrations, then the app)
	@COMPOSE_CMD='$(PROD)' sh scripts/prod/net-fix.sh $(PROD_PROJECT)_default $(PROD_NET_PREFIX)
	@MODE=if-pending $(PROD_SCRIPT_ENV) sh scripts/prod/pre-update.sh
	$(PROD) up -d --wait
	@echo "$(if $(filter ezh_prod,$(PROD_PROJECT)),production,stage ($(PROD_PROJECT))) is up: http://$(PROD_BIND):$(PROD_PORT)"
	@sh scripts/prod/access-check.sh --note '$(PROD_ALLOWED)'
	@if [ '$(AUTO_ON_UP)' = 1 ]; then $(PROD_SCRIPT_ENV) $(PROD_AUTO_ENV) AUTO_BACKUP_TIMEOUT='$(AUTO_BACKUP_TIMEOUT)' STATUS_TARGET='$(PROD_PROJECT:ezh_%=%)-backup-auto-status' sh scripts/prod/auto-backup-hook.sh; fi

prod-update: prod-check ## After git pull: backup (if data exists), build, start. THE way to update
	@# only LOOK for a subnet clash first (stops nothing); the one-time network move itself happens inside prod-up, after backup and build
	@COMPOSE_CMD='$(PROD)' sh scripts/prod/net-fix.sh $(PROD_PROJECT)_default $(PROD_NET_PREFIX) check
	@MODE=always $(PROD_SCRIPT_ENV) sh scripts/prod/pre-update.sh
	@$(MAKE) --no-print-directory prod-build PROD_ENV='$(PROD_ENV)' PROD_PROJECT='$(PROD_PROJECT)'
	@$(MAKE) --no-print-directory prod-up SKIP=1 PROD_ENV='$(PROD_ENV)' PROD_PROJECT='$(PROD_PROJECT)'

prod-down: ## Stop production (containers are removed, the database volume is kept); takes an automatic backup first when the newest is old
	@if [ '$(AUTO_ON_UP)' = 1 ]; then $(PROD_SCRIPT_ENV) $(PROD_AUTO_ENV) AUTO_BACKUP_TIMEOUT='$(AUTO_BACKUP_TIMEOUT)' STATUS_TARGET='$(PROD_PROJECT:ezh_%=%)-backup-auto-status' sh scripts/prod/auto-backup-hook.sh; fi
	$(PROD) down

prod-logs: ## Follow production logs
	$(PROD) logs -f --tail=100

prod-status: ## Is production running and healthy?
	$(PROD) ps -a
	@curl -fsS --max-time 5 http://$(PROD_BIND):$(PROD_PORT)/api/health && echo " <- /api/health" || echo "app did not answer on $(PROD_BIND):$(PROD_PORT)"
	@PROBE_EXEC='$(PROD) exec -T postgres' PROBE_GATEWAY='$(PROD_NET_PREFIX).1' sh scripts/prod/access-check.sh http://$(PROD_BIND):$(PROD_PORT) '$(PROD_ALLOWED)'
	@$(PROD_SCRIPT_ENV) $(PROD_AUTO_ENV) REPO='$(CURDIR)' sh scripts/prod/auto-backup-status.sh --brief

prod-migrate: prod-check ## Apply pending database migrations by hand (prod-up already does this)
	$(PROD) up -d --wait postgres
	$(PROD) run --rm migrate

prod-backup: prod-check ## Dump the production database to backups/ (keeps the newest BACKUP_KEEP)
	@$(PROD_SCRIPT_ENV) sh scripts/prod/backup.sh

prod-restore: prod-check ## Restore backups/<file> (needs FILE=... CONFIRM=<database name>); takes a safety backup first
	@$(PROD_SCRIPT_ENV) sh scripts/prod/restore.sh '$(FILE)' '$(CONFIRM)'

prod-backup-verify: prod-check ## Is a backup restorable? FILE=backups/<file>; tries it in a scratch database, real data untouched
	@$(PROD_SCRIPT_ENV) sh scripts/prod/verify.sh '$(FILE)'

# The owner's account commands on the real app (docs/DEPLOYMENT.md "บัญชีและรหัสผ่าน"). They run in a one-off container of the
# `migrate` service next to the running app (scripts/prod/users.sh): owner / password need a terminal (the password is typed
# hidden there); make ci-user-owner with a pipe (the CI prod-image job) and the e2e stack's owner (make e2e) are the test
# paths and nothing else may use one.
prod-user-owner: prod-check ## Set YOUR login name and password (the existing learner, all data kept); run again to rename / change it
	@$(PROD_SCRIPT_ENV) sh scripts/prod/users.sh owner

prod-user-password: prod-check ## Set a new password for a learner (forgotten / lost phone); signs them out on every device
	@$(PROD_SCRIPT_ENV) sh scripts/prod/users.sh password

prod-user-list: prod-check ## List the accounts: names, owner, password set, sessions, last seen (never a password or hash)
	@$(PROD_SCRIPT_ENV) sh scripts/prod/users.sh list

prod-user-add: prod-check ## Add a learner (your partner): name + password typed on the terminal; their day 1 starts at their first sign-in
	@$(PROD_SCRIPT_ENV) sh scripts/prod/users.sh add

prod-user-remove: prod-check ## Remove a learner and ALL their learning data (backup first; type the name to confirm; cannot be undone)
	@$(PROD_SCRIPT_ENV) sh scripts/prod/users.sh remove

# Automatic daily backup: a systemd USER timer (no sudo) runs `make prod-backup-auto-run`; prod-up / prod-down add a backup when the
# newest one is old. Only the real project gets a timer; `make stage-backup-auto-run` runs the same script against the stage stack.
prod-backup-auto-run: prod-check ## (what the timer runs) automatic backup unless Docker/stack is off or the newest backup is < 22 h old
	@$(PROD_SCRIPT_ENV) $(PROD_AUTO_ENV) sh scripts/prod/auto-backup.sh

prod-backup-auto-install: ## Turn ON the automatic daily backup (systemd user timer, no sudo; production only)
	@sh scripts/prod/auto-backup-install.sh install '$(PROD_PROJECT)'

prod-backup-auto-uninstall: ## Turn OFF the automatic daily backup (existing backups are kept)
	@sh scripts/prod/auto-backup-install.sh uninstall '$(PROD_PROJECT)'

prod-backup-auto-status: ## Is the automatic backup installed? Next run, last result, newest backup and its age
	@$(PROD_SCRIPT_ENV) $(PROD_AUTO_ENV) REPO='$(CURDIR)' sh scripts/prod/auto-backup-status.sh

# ---- Stage and ci: throwaway copies of the production stack (never the real data) ---------------------------------
# stage-<anything> / ci-<anything> = prod-<anything> with their own env file, compose project, image and backup folder:
#   stage: .env.stage, project ezh_stage, image ezh-stage-app, backups-stage/, database english_zero_to_hero_stage, port 3190
#   ci:    .env.ci,    project ezh_ci,    image ezh-ci-app,    backups-ci/,    database english_zero_to_hero_ci,    port 3195
# e.g. stage-build, stage-up, stage-status, stage-backup, stage-restore FILE=... CONFIRM=english_zero_to_hero_stage,
# stage-update, stage-logs, stage-roundtrip (a real backup/restore round trip with a marker row).
stage-init: ## Create .env.stage (own password, database english_zero_to_hero_stage, port 3190)
	@$(MAKE) --no-print-directory prod-init PROD_ENV=.env.stage PROD_PROJECT=ezh_stage
	@sed -i -e 's/^POSTGRES_DB=.*/POSTGRES_DB=english_zero_to_hero_stage/' -e 's/^APP_PORT=.*/APP_PORT=3190/' .env.stage

ci-init: ## Create .env.ci for the CI job (database english_zero_to_hero_ci, port 3195)
	@$(MAKE) --no-print-directory prod-init PROD_ENV=.env.ci PROD_PROJECT=ezh_ci
	@sed -i -e 's/^POSTGRES_DB=.*/POSTGRES_DB=english_zero_to_hero_ci/' -e 's/^APP_PORT=.*/APP_PORT=3195/' .env.ci

stage-down: ## Remove the stage stack AND its volume and backups-stage/ (only ever the project ezh_stage)
	$(COMPOSE) -p ezh_stage -f docker-compose.prod.yml --env-file .env.stage down -v --remove-orphans
	@rm -f backups-stage/*.dump backups-stage/*.partial backups-stage/*.unverified backups-stage/*.verify-failed; rmdir backups-stage 2>/dev/null || true

ci-down: ## Remove the ci stack AND its volume and backups-ci/ (only ever the project ezh_ci)
	$(COMPOSE) -p ezh_ci -f docker-compose.prod.yml --env-file .env.ci down -v --remove-orphans
	@rm -f backups-ci/*.dump backups-ci/*.partial backups-ci/*.unverified backups-ci/*.verify-failed; rmdir backups-ci 2>/dev/null || true

stage-%:
	@$(MAKE) --no-print-directory prod-$* PROD_ENV=.env.stage PROD_PROJECT=ezh_stage

ci-%:
	@$(MAKE) --no-print-directory prod-$* PROD_ENV=.env.ci PROD_PROJECT=ezh_ci

# Internal, reached only as stage-roundtrip / ci-roundtrip. For the real app (make prod-roundtrip) the script gets the
# target "prod" and refuses before it touches anything: scripts/prod/roundtrip.sh has no switch to allow it.
prod-roundtrip: prod-check
	@$(PROD_SCRIPT_ENV) sh scripts/prod/roundtrip.sh '$(patsubst ezh_%,%,$(PROD_PROJECT))'
