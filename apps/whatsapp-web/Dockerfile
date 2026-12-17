FROM mcr.microsoft.com/playwright:v1.58.2-noble

WORKDIR /bridge
COPY package*.json ./
RUN npm ci --omit=dev
COPY server.mjs waha.mjs ./
RUN install -d -o pwuser -g pwuser -m 700 /session

USER pwuser
CMD ["xvfb-run", "-a", "node", "server.mjs"]
