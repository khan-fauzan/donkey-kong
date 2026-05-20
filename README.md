# Greenhouse Sprayer

A single-player WebGL arcade shooter inspired by the play style of Donkey Kong 3: move Stanley, spray upward, protect the flowers, clear waves of insects, and push the central ape to the top of the greenhouse.

## Run locally

```bash
npm start
```

Open `http://localhost`.

## Controls

- Move: arrow keys or WASD
- Spray: Space
- Restart after game over: Start Game

## Deploy to Amazon App Runner

The project includes two App Runner paths:

- `apprunner.yaml` for source-based App Runner deployments from a connected repository.
- `scripts/deploy-apprunner.sh` for Docker image deployments through ECR.

For the script path, configure AWS credentials and an App Runner ECR access role, then run:

```bash
export AWS_REGION=us-east-1
export APPRUNNER_ACCESS_ROLE_ARN=arn:aws:iam::<account-id>:role/service-role/AppRunnerECRAccessRole
npm run deploy:apprunner
```

Optional environment variables:

- `SERVICE_NAME` defaults to `greenhouse-sprayer`
- `IMAGE_REPOSITORY_NAME` defaults to `greenhouse-sprayer`
