#!/usr/bin/env bash
set -euo pipefail

SERVICE_NAME="${SERVICE_NAME:-greenhouse-sprayer}"
AWS_REGION="${AWS_REGION:-us-east-1}"
IMAGE_REPOSITORY_NAME="${IMAGE_REPOSITORY_NAME:-greenhouse-sprayer}"

if ! command -v aws >/dev/null 2>&1; then
  echo "aws CLI is required." >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is required." >&2
  exit 1
fi

ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
ECR_URI="${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${IMAGE_REPOSITORY_NAME}"

aws ecr describe-repositories --repository-names "${IMAGE_REPOSITORY_NAME}" --region "${AWS_REGION}" >/dev/null 2>&1 \
  || aws ecr create-repository --repository-name "${IMAGE_REPOSITORY_NAME}" --region "${AWS_REGION}" >/dev/null

aws ecr get-login-password --region "${AWS_REGION}" \
  | docker login --username AWS --password-stdin "${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"

docker build -t "${IMAGE_REPOSITORY_NAME}:latest" .
docker tag "${IMAGE_REPOSITORY_NAME}:latest" "${ECR_URI}:latest"
docker push "${ECR_URI}:latest"

ROLE_ARN="${APPRUNNER_ACCESS_ROLE_ARN:-}"
if [[ -z "${ROLE_ARN}" ]]; then
  echo "Set APPRUNNER_ACCESS_ROLE_ARN to an App Runner ECR access role ARN before creating the service." >&2
  echo "Image pushed: ${ECR_URI}:latest" >&2
  exit 2
fi

SERVICE_ARN="$(aws apprunner list-services --region "${AWS_REGION}" \
  --query "ServiceSummaryList[?ServiceName=='${SERVICE_NAME}'].ServiceArn | [0]" \
  --output text)"

if [[ "${SERVICE_ARN}" == "None" ]]; then
  aws apprunner create-service \
    --region "${AWS_REGION}" \
    --service-name "${SERVICE_NAME}" \
    --source-configuration "ImageRepository={ImageIdentifier=${ECR_URI}:latest,ImageRepositoryType=ECR,ImageConfiguration={Port=80}},AuthenticationConfiguration={AccessRoleArn=${ROLE_ARN}},AutoDeploymentsEnabled=true"
else
  aws apprunner start-deployment \
    --region "${AWS_REGION}" \
    --service-arn "${SERVICE_ARN}"
fi
