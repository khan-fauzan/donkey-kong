FROM node:20-alpine

WORKDIR /app
COPY package.json server.mjs index.html ./
COPY src ./src

ENV NODE_ENV=production
ENV PORT=80
EXPOSE 80

CMD ["node", "server.mjs"]
