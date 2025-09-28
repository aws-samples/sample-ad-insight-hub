# Variables
AWS_ACCOUNT_ID := $(shell aws sts get-caller-identity --query Account --output text)
AWS_REGION := $(shell aws configure get region)
DOCKER_REPO := $(AWS_ACCOUNT_ID).dkr.ecr.$(AWS_REGION).amazonaws.com
IMAGE_NAME := ad-insight-hub/video-labeling
TAG := latest
TEST_IMAGE_NAME := $(IMAGE_NAME)-test

# Docker build targets
.PHONY: build
build:
	docker build --platform linux/amd64 -t $(DOCKER_REPO)/$(IMAGE_NAME):$(TAG) .

.PHONY: build-test
build-test:
	docker build -t $(TEST_IMAGE_NAME) -f Dockerfile.test .

# Testing targets
.PHONY: test
test: build-test
	docker run --rm $(TEST_IMAGE_NAME) pytest -v

.PHONY: test-coverage
test-coverage: build-test
	docker run --rm $(TEST_IMAGE_NAME) pytest --cov=src --cov-report=term-missing --cov-report=html

# Linting and formatting
.PHONY: lint
lint: build-test
	docker run --rm $(TEST_IMAGE_NAME) flake8 src
	docker run --rm $(TEST_IMAGE_NAME) mypy src
	docker run --rm $(TEST_IMAGE_NAME) black --check src
	docker run --rm $(TEST_IMAGE_NAME) isort --check-only src

.PHONY: format
format: build-test
	docker run --rm -v $(PWD)/src:/app/src $(TEST_IMAGE_NAME) black src
	docker run --rm -v $(PWD)/src:/app/src $(TEST_IMAGE_NAME) isort src

# Run the service locally
.PHONY: run
run: build
	docker run --rm \
		-v $(PWD)/data:/data \
		$(DOCKER_REPO)/$(IMAGE_NAME):$(TAG) \
		--video-path /data/input.mp4 \
		--output-path /data/frames \
		--frame-width 1280 \
		--frame-interval 30

# Clean up
.PHONY: clean
clean:
	rm -rf .pytest_cache
	rm -rf .coverage
	rm -rf htmlcov
	rm -rf .mypy_cache
	rm -rf __pycache__
	rm -rf src/__pycache__
	rm -rf src/*.pyc

# Push to registry
.PHONY: push
push: build
	docker push $(DOCKER_REPO)/$(IMAGE_NAME):$(TAG)

# Development environment
.PHONY: dev-env
dev-env:
	python3 -m venv venv
	. venv/bin/activate && pip install -r requirements.txt

# Help target
.PHONY: help
help:
	@echo "Available targets:"
	@echo "  build          - Build the Docker image"
	@echo "  build-test     - Build the test Docker image"
	@echo "  test           - Run tests in Docker"
	@echo "  test-coverage  - Run tests with coverage report"
	@echo "  lint           - Run linting checks"
	@echo "  format         - Format code"
	@echo "  run           - Run the service locally"
	@echo "  clean         - Clean up generated files"
	@echo "  push          - Push Docker image to registry"
	@echo "  dev-env       - Set up development environment"
	@echo "  help          - Show this help message"
