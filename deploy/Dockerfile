# Runs what `npm run build` made. The build holds no native code, so it runs on the ARM server
# although it was built elsewhere, and the server never has to build anything itself.
FROM node:24-alpine
WORKDIR /app
RUN mkdir /data && chown node /data
COPY dist .
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8000 DATA_DIR=/data
CMD ["node", "server.mjs"]
