# Dictate — development commands.
#
# `make go` runs the whole stack in Docker (docker-compose.yml): PostgreSQL, the telemetry stack, the
# NestJS API (back-end/) and the Next.js app (front-end/), with hot reload. Only Docker and make are
# needed on the host. `make go-local` keeps the hybrid setup: infrastructure in Docker, the two apps
# on the host (needs Node.js and pnpm). Every target loads the root .env.
#
#   make            list the targets
#   make go         first run / daily start, everything in Docker

-include .env
export

# Host ports (override any of them in .env). URLs that depend on them are derived.
WEB_PORT ?= 3000
PORT ?= 4001
JAEGER_UI_PORT ?= 16687
NEXT_PUBLIC_API_URL ?= http://localhost:$(PORT)/api
export WEB_PORT PORT NEXT_PUBLIC_API_URL

DC  := docker compose --file docker-compose.yml
APP := $(DC) --profile app
API := pnpm --filter back-end
WEB := pnpm --filter front-end

# Test and quality targets run inside the API container when it is up (`make go`): the host
# needs no Node.js. Without it (`make go-local`) they use the host's pnpm.
IN_DOCKER := $(shell docker ps -q --filter name=^dictate-api$$ 2>/dev/null)
ifneq ($(IN_DOCKER),)
CHECK_PNPM := $(APP) exec api pnpm
# Inside the network PostgreSQL is `postgres:5432`, not the host port in .env.
DOCKER_TEST_DATABASE_URL := postgresql://$(or $(POSTGRES_USER),dictate):$(or $(POSTGRES_PASSWORD),dictate)@postgres:5432/dictate_test
else
CHECK_PNPM := pnpm
endif
CHECK_API := $(CHECK_PNPM) --filter back-end

# Positional arguments: `make db-migration create_campaigns`
ARGS := $(filter-out $(firstword $(MAKECMDGOALS)),$(MAKECMDGOALS))

.DEFAULT_GOAL := help

.PHONY: log logs-api logs-api-errors traces replay catalog-export
.PHONY: help go go-local go-hard env app-logs up down restart ps logs setup dev api web \
	db-migrate db-revert db-status db-seed db-reset db-migration db-shell \
	test test-unit test-e2e evals lint typecheck build clean

help: ## Show this help
	@printf "\nUsage: make <target> [args]\n\n"
	@grep -hE '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'
	@printf "\n"

# ---------------------------------------------------------------------------- lifecycle

go: env ## Start everything in Docker: infra, deps, migrations, seed, API + web (then follow logs)
	$(APP) up -d --build
	@printf "\nWeb: http://localhost:$(WEB_PORT)   API: http://localhost:$(PORT)/api   Jaeger: http://localhost:$(JAEGER_UI_PORT)\n"
	@printf "Following the logs. Ctrl+C stops following; the stack keeps running (make down stops it).\n\n"
	$(APP) logs -f --tail=20 deps api web

go-local: env up setup db-migrate db-seed dev ## Hybrid: infra in Docker, API + web on the host (needs Node.js + pnpm)

app-logs: ## Follow the API and web container logs
	$(APP) logs -f --tail=50 api web

go-hard: env ## Full reset: wipe the database and dependency volumes and local data, then `make go`
	$(APP) down --volumes
	rm -rf back-end/data
	@$(MAKE) go

env: ## Create .env from .env.example when missing and generate empty secrets
	@test -f .env || (cp .env.example .env && echo "Created .env from .env.example")
	@for key in CREDENTIALS_SECRET JWT_SECRET; do \
		if grep -qE "^$$key=$$" .env; then \
			value=$$(openssl rand -hex 24); \
			sed -i.bak "s/^$$key=$$/$$key=$$value/" .env && rm -f .env.bak; \
			echo "Generated $$key in .env"; \
		fi; \
	done
	@grep -qE '^OPENAI_API_KEY=.+' .env || echo "\033[33mOPENAI_API_KEY is empty in .env: the chat and the LLM step of discovery need it.\033[0m"
	@# A URL that points at localhost on a port other than its port variable is a leftover from a
	@# .env written before URLs were derived: it would silently override the port (e.g. CORS breaks).
	@for pair in FRONTEND_ORIGIN:WEB_PORT:3000 NEXT_PUBLIC_API_URL:PORT:4001 DATABASE_URL:POSTGRES_PORT:5442 \
		TEST_DATABASE_URL:POSTGRES_PORT:5442 OTEL_EXPORTER_OTLP_ENDPOINT:OTEL_COLLECTOR_PORT:4319; do \
		url=$${pair%%:*}; rest=$${pair#*:}; var=$${rest%%:*}; default=$${rest#*:}; \
		eval "value=\$${$$url:-}"; eval "port=\$${$$var:-$$default}"; \
		case "$$value" in *localhost:*|*127.0.0.1:*) case "$$value" in *:"$$port"/*|*:"$$port") ;; \
			*) printf "\033[33m.env sets %s to another localhost port than %s=%s. Comment that line out so it follows the port.\033[0m\n" "$$url" "$$var" "$$port";; \
		esac;; esac; \
	done

up: env ## Start PostgreSQL, the OpenTelemetry Collector and Jaeger (waits until healthy)
	$(DC) up -d --wait

down: ## Stop every container, the apps included (data is kept)
	$(APP) down

restart: down up ## Restart the containers

ps: ## Show the containers
	$(APP) ps

logs: ## Follow the container logs (PostgreSQL)
	$(DC) logs -f --tail=20

log: ## Follow the API log file live, pretty printed (back-end/logs/current.log)
	@test -e back-end/logs/current.log || (echo "No API log yet: start the API with make go or make api." && exit 1)
	@if command -v pnpm >/dev/null 2>&1; then \
		tail -n 50 -F back-end/logs/current.log | $(API) exec pino-pretty --translateTime SYS:HH:MM:ss.l --ignore pid,hostname; \
	else \
		$(APP) exec api sh -c 'tail -n 50 -F back-end/logs/current.log | back-end/node_modules/.bin/pino-pretty --colorize --translateTime SYS:HH:MM:ss.l --ignore pid,hostname'; \
	fi

logs-api: log ## Same as make log

traces: ## Open the Jaeger UI (traces of every request, chat turn and action)
	@url=http://localhost:$${JAEGER_UI_PORT:-16687}; echo "Jaeger: $$url"; (command -v open >/dev/null && open $$url) || (command -v xdg-open >/dev/null && xdg-open $$url) || true

logs-api-errors: ## Show the last warnings and errors from the API log as JSON
	@grep -hE '"level":(40|50|60)' back-end/logs/api*.log 2>/dev/null | tail -n 50 || echo "No warnings or errors."

setup: ## Install dependencies
	pnpm install

# ---------------------------------------------------------------------------- run

dev: db-migrate ## Run the API and the web app together (hot reload)
	pnpm dev

api: ## Run only the API (nest start --watch)
	$(API) dev

web: ## Run only the web app (next dev)
	$(WEB) dev

catalog-export: ## Copy the published catalog into catalog/brevo.catalog.json (committed with the replay evidence)
	cp back-end/data/catalog.json catalog/brevo.catalog.json

replay: ## Replay the catalog with a fresh agent per action and mark what it reproduced (ONLY=get_lists,create_list)
	$(APP) exec api pnpm --filter back-end replay $(if $(ONLY),--only $(ONLY),)

# ---------------------------------------------------------------------------- database

db-migrate: ## Apply pending migrations
	$(API) db:migrate

db-revert: ## Revert the last migration
	$(API) db:revert

db-status: ## List migrations and their state
	$(API) db:status

db-seed: ## Create the default user when missing (docs/authentication.md)
	$(API) db:seed

db-reset: ## Drop every table, then migrate and seed again
	$(API) db:reset

db-migration: ## Create an empty migration: make db-migration create_campaigns
	$(API) db:migration $(ARGS)

db-shell: ## Open psql on the development database
	$(DC) exec postgres psql -U $(POSTGRES_USER) -d $(POSTGRES_DB)

# ---------------------------------------------------------------------------- quality

test: test-unit test-e2e ## Run every test (the e2e suite uses the real PostgreSQL)

test-unit: ## Run the API unit tests
	$(CHECK_API) test

test-e2e: up ## Run the API e2e tests against PostgreSQL (database dictate_test)
	$(if $(IN_DOCKER),$(APP) exec -e TEST_DATABASE_URL=$(DOCKER_TEST_DATABASE_URL) api pnpm --filter back-end,$(API)) test:e2e

evals: ## Run the agent evals: real model, Brevo double (ONLY=… REPEAT=3 MIN_PASS_RATE=0.66 MODEL=… JUDGE_MODEL=… JUDGES=false LANGSMITH=1)
	$(if $(IN_DOCKER),$(APP) exec $(foreach v,$(EVAL_VARS),-e $(v)) api pnpm --filter back-end,$(EVAL_VARS) $(API)) evals

# LangSmith gets results only with LANGSMITH=1; otherwise nothing leaves the machine.
EVAL_VARS = EVAL_ONLY=$(ONLY) EVAL_REPEAT=$(or $(REPEAT),3) EVAL_MIN_PASS_RATE=$(or $(MIN_PASS_RATE),0.66) EVAL_JUDGES=$(if $(filter false,$(JUDGES)),false,true) \
	EVAL_JUDGE_MODEL=$(or $(JUDGE_MODEL),$(EVAL_JUDGE_MODEL)) $(if $(MODEL),LLM_MODEL=$(MODEL),) LANGSMITH_TRACING=$(if $(LANGSMITH),true,false) \
	LANGSMITH_TEST_TRACKING=$(if $(LANGSMITH),true,false) GIT_COMMIT=$(shell git rev-parse --short HEAD 2>/dev/null)

lint: ## Lint every workspace
	$(CHECK_PNPM) lint

typecheck: ## Type check the API
	$(CHECK_API) typecheck

build: ## Production build of both apps
	pnpm build

clean: ## Remove build output
	rm -rf back-end/dist front-end/.next

# Swallow positional arguments so `make db-migration create_campaigns` does not look for a target.
%:
	@:
