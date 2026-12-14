FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
# Select only worker roots, preserving locked versions and integrity hashes.
RUN node -e 'const p=require("./package-lock.json").packages; const dependencies=Object.fromEntries(["@next/env","@supabase/supabase-js","yauzl","yazl","zod"].map(n=>[n,p["node_modules/"+n].version])); require("fs").writeFileSync("package.json",JSON.stringify({private:true,dependencies}))' \
    && npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY scripts/data-transfer-worker.mjs ./scripts/
COPY scripts/lib/data-transfer-worker.mjs scripts/lib/data-transfer-io.mjs scripts/lib/data-transfer-runtime.mjs ./scripts/lib/
COPY src/lib/csv.ts src/lib/waiver-schema.ts src/lib/storage-path.ts src/lib/data-transfer-core.mjs ./src/lib/
USER node
ENV FLATWAIVER_WORKER_MODE=vps TMPDIR=/scratch
COPY scripts/lib/worker-scratch.mjs ./scripts/lib/
CMD ["node","--disable-warning=MODULE_TYPELESS_PACKAGE_JSON","--experimental-strip-types","scripts/data-transfer-worker.mjs"]
