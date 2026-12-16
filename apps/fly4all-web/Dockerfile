FROM mcr.microsoft.com/playwright:v1.58.2-noble

WORKDIR /bridge
COPY package*.json ./
RUN npm ci --omit=dev
COPY server.mjs search.mjs details.mjs ./

USER pwuser
CMD ["node", "server.mjs"]
