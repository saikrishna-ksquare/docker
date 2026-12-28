# Docker Hands-On Notes — React + Node.js Application

**Environment:** Windows, Docker Desktop with WSL2 backend\
**Project:** React frontend (`frontend/`) + Node.js/Express backend (`backend/`)\
**Goal:** Put both apps in containers. Connect them with Docker networking. Route API traffic through Nginx. Run separate development and production Compose stacks.

> **How to use this file:** Read top to bottom the first time. Run commands from the project root (`react-node-docker-demo/`). Use the **If it fails** boxes when something breaks. Use the **Think like an FDE** boxes to check the *why*, not only the *how*.
>
> **FDE** = Forward Deployed Engineer. This is the engineer who sits with the customer, ships the working system, and fixes problems under time pressure. An FDE asks three questions for every step: *Does it work? How do I know it works? What do I do when it breaks?*

> **Project facts:**
> - Backend: Express app, listens on port `3001`, exposes `GET /messages`, returns `{ "message": "..." }`.
> - Frontend: React (Create React App + MUI), calls `/api/messages` (relative URL), served by Nginx on container port `80`.
> - Nginx proxy target: `http://backend:3001/` (the Compose service name).
> - Dev stack: frontend on host port `3000`, backend on host port `3001`.
> - Prod stack: frontend on host port `8080`, backend has no host port (internal only).

---

## 1. Complete workflow — Mermaid diagram

```mermaid
flowchart TD
    A["1. Install Docker Desktop and verify"] --> B["2. Explore React + Node.js project"]
    B --> C["3. Backend containerization"]
    C --> C1["Write backend Dockerfile"]
    C1 --> C2["Create backend .dockerignore"]
    C2 --> C3["Build backend image"]
    C3 --> C4["Run backend container"]
    C4 --> C5["Publish port 3001"]
    C5 --> D["4. Docker networking"]
    D --> D1["Inspect container and network"]
    D1 --> D2["Create custom bridge network"]
    D2 --> D3["Test container-to-container DNS and HTTP"]
    D3 --> E["5. Backend runtime settings"]
    E --> E1["Add health check"]
    E1 --> E2["Set restart policy"]
    E2 --> E3["Set environment variables"]
    E3 --> F["6. Frontend containerization"]
    F --> F1["Write multi-stage frontend Dockerfile"]
    F1 --> F2["Create frontend .dockerignore"]
    F2 --> F3["Build frontend image"]
    F3 --> F4["Run frontend container"]
    F4 --> G["7. Nginx reverse proxy"]
    G --> G1["Configure /api routing"]
    G1 --> G2["React calls relative /api/messages"]
    G2 --> G3["Nginx forwards request to backend"]
    G3 --> H["8. Docker Compose"]
    H --> H1["Create development Compose file"]
    H1 --> H2["Run and verify dev stack"]
    H2 --> I["9. Production-like local stack"]
    I --> I1["Create production Compose file"]
    I1 --> I2["Health-based service dependency"]
    I2 --> I3["Resource limits and log rotation"]
    I3 --> J["10. Security hardening"]
    J --> J1["Run backend as non-root user"]
    J1 --> K["11. Image inspection and optimization"]
    K --> K1["Inspect image size and history"]
    K1 --> K2["Optional: scan images with Docker Scout"]
```

**How to read this diagram:** Follow the arrows from top to bottom. Each box is a small goal. Do not skip a box. If a box fails, fix it before you move on. A later step depends on the layer below it.

---

## 2. Architecture — how the pieces fit

### 2.1 Component diagram

```mermaid
flowchart LR
    U["Browser"] -->|"http://localhost:3000 (dev)<br/>http://localhost:8080 (prod)"| N["Frontend container<br/>Nginx + React static build"]
    N -->|"GET /api/messages<br/>proxied to backend:3001/messages"| B["Backend container<br/>Node.js + Express :3001"]
    B -->|JSON response| N
    N -->|React files and JSON| U
    subgraph NET["Docker bridge network (dev: fde-network, prod: app-network)"]
        N
        B
    end
```

**What this shows:** The browser talks only to the frontend container. The frontend container talks to the backend container. The backend has no public browser URL in production. This is one entry point, two private services.

### 2.2 Request sequence after Nginx reverse proxy

```mermaid
sequenceDiagram
    participant U as Browser
    participant N as Frontend Nginx
    participant B as Node.js Backend

    U->>N: GET /
    N-->>U: index.html + React files
    U->>N: GET /api/messages
    N->>B: GET http://backend:3001/messages
    B-->>N: 200 JSON { message }
    N-->>U: 200 JSON { message }
```

**What to notice:** The browser never sees the name `backend` or port `3001`. Only Nginx knows the backend address. The browser uses one origin, so there is no CORS problem in the browser.

### 2.3 Development vs production stack

```mermaid
flowchart TB
    subgraph DEV["docker-compose.dev.yml"]
        D1["Host :3000"] --> DF["frontend :80"]
        DF --> DB["backend :3001"]
        D2["Host :3001"] --> DB
    end
    subgraph PROD["docker-compose.prod.yml"]
        P1["Host :8080"] --> PF["frontend :80<br/>mem 256m, cpus 0.5"]
        PF --> PB["backend :3001<br/>mem 512m, cpus 0.5<br/>no host port"]
    end
```

**Why two files:** In development you want direct access to the backend on port `3001` for debugging. In production you want only the frontend reachable from outside. The two files make this difference explicit.

---

# Part A — Environment and project understanding

## 3. Docker installation and environment setup

Docker Desktop gives you three things: the Docker Engine (the service that builds and runs containers), the Docker CLI (the `docker` command), and a GUI. On Windows, Docker Desktop uses WSL2 as the Linux backend.

### Install (one option)

```powershell
winget install -e --id Docker.DockerDesktop
```

Then start Docker Desktop. Wait until the engine status is green/running.

### Verify the install

```powershell
docker --version
docker compose version
docker version
docker info
```

### What each command does

| Command | What it does | What "good" looks like |
|---|---|---|
| `docker --version` | Prints the Docker CLI version. | `Docker version 27.x.x` |
| `docker compose version` | Prints the Compose plugin version. | `Docker Compose version v2.x.x` |
| `docker version` | Shows **both** the CLI (client) and the Engine (server) versions. | A `Server:` section with version and OS/Arch. |
| `docker info` | Shows engine details: storage driver, runtime, CPU/RAM, running containers. | No error at the end. A big info block. |

### Small concepts

- **Docker CLI:** the `docker` command. It sends requests to Docker Engine.
- **Docker Engine:** the background service. It builds images and runs containers.
- **Docker Desktop:** the Windows app that starts and manages the Engine. It also gives a GUI.
- **WSL2:** a Windows feature. It gives a small Linux kernel. Docker Desktop uses it to run Linux containers.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `docker: command not found` or `'docker' is not recognized` | Docker Desktop is not installed, or the terminal was opened before install. | Install Docker Desktop. Close and reopen the terminal (or restart the PC). |
| `error during connect: ... The system cannot find the file specified` | Docker Desktop is not running. | Start Docker Desktop. Wait for the whale icon to stop moving. |
| `docker compose` says unknown command | Old Docker version, or Compose v1 only. | Install/update Docker Desktop. Use `docker-compose` only if v2 is not available. |
| `docker version` shows Client but no Server | Engine is still starting, WSL2 is not ready, or virtualization is off. | Wait. Check Docker Desktop settings. Check that WSL2 is installed (`wsl --status`). |
| WSL2 error on startup | Windows features missing. | Run `wsl --install` in an admin terminal and reboot. |

> **Think like an FDE:** Do not start debugging your app until `docker version` shows a **Server** section. If the engine is down, every later error is noise.

---

## 4. Docker CLI and Docker Desktop

The CLI is for repeatable commands, scripts, and debugging. Docker Desktop is for looking at containers, images, volumes, and resource usage with your eyes.

### Useful commands

```powershell
docker help
docker ps
docker ps -a
docker images
docker network ls
docker volume ls
docker system df
```

### What each command does

| Command | What it does | When an FDE uses it |
|---|---|---|
| `docker help` | Lists all Docker commands and short help. | When you forget a command name. |
| `docker ps` | Lists **running** containers: ID, image, status, ports, names. | "Is my app up?" |
| `docker ps -a` | Lists **all** containers, including stopped and crashed ones. | "Why did my container exit?" |
| `docker images` | Lists local images with tags and sizes. | "Did my build create the image?" |
| `docker network ls` | Lists Docker networks. | "Is my custom network there?" |
| `docker volume ls` | Lists Docker volumes. | "Where is my data stored?" |
| `docker system df` | Shows disk used by images, containers, volumes, build cache. | "Why is my disk full?" |

### Small concept: image vs container

An **image** is a packaged template (read-only). A **container** is a running or stopped instance created from that image. One image can create many containers.

```mermaid
flowchart LR
    DF["Dockerfile<br/>instructions"] -->|docker build| IMG["Image<br/>fde-backend:v3"]
    IMG -->|docker run| C1["Container<br/>fde-backend-dev"]
    IMG -->|docker run| C2["Container<br/>fde-backend-test"]
```

**How to read it:** You build the image once. You can run it many times. Deleting a container does not delete the image. Changing a container does not change the image.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `docker ps` is empty | No containers are running. | Run `docker ps -a` to see stopped ones. |
| `permission denied` on Linux/WSL | User is not in the `docker` group. | Add the user to `docker` group, or use `sudo`. On Windows with Docker Desktop, this should not happen. |
| `docker system df` shows huge build cache | Old builds are cached. | `docker builder prune` (removes build cache). Use with care. |

---

## 5. Exploring the React + Node.js project

The project already had a React frontend and an Express backend.

### Project structure

```text
react-node-docker-demo/
├── backend/
│   ├── index.js              # Express app, GET /messages on port 3001
│   ├── package.json
│   ├── package-lock.json
│   ├── Dockerfile
│   └── .dockerignore
├── frontend/
│   ├── src/App.js            # React UI, fetches /api/messages
│   ├── src/index.js
│   ├── public/index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── Dockerfile
│   ├── .dockerignore
│   └── nginx.conf            # Serves React, proxies /api/ to backend:3001
├── docker-compose.dev.yml
├── docker-compose.prod.yml
└── docker-hands-on-notes.md
```

### Navigate and inspect

```powershell
Get-Location
Get-ChildItem
Get-ChildItem .\backend
Get-ChildItem .\frontend
Get-Content .\backend\package.json
Get-Content .\frontend\package.json
```

### What each command does

| Command | What it does |
|---|---|
| `Get-Location` | Shows the current folder. Make sure it is the project root. |
| `Get-ChildItem` | Lists files and folders. |
| `Get-ChildItem .\backend` | Lists files in the backend folder. |
| `Get-Content .\backend\package.json` | Prints the file contents. |

### App behavior

- The Express backend listens on port `3001`. It exposes `GET /messages`. It returns a random message in JSON: `{ "message": "..." }`.
- The React frontend shows the message. It has a **Refresh Message** button.
- At first, the frontend called `http://localhost:3001/messages`. This works on the developer's machine but not through a container proxy.
- Later, it was changed to `/api/messages`. A relative URL. Now Nginx can receive the call and forward it to the backend.

### Small concept: localhost

`localhost` means **the same network namespace**. Inside a container, `localhost` means that container. It does **not** mean the Windows host and does **not** mean another container. Containers must talk through a shared Docker network by DNS name.

### What the app looks like as a diagram

```mermaid
flowchart LR
    A["frontend/src/App.js<br/>fetch('/api/messages')"] -->|GET /api/messages| N["Nginx in frontend container"]
    N -->|GET /messages| B["backend/index.js<br/>app.get('/messages')"]
    B -->|"{ message: random }"| N
    N --> A
```

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `Get-Content` cannot find path | Wrong folder, or filename typo (`pakage.json`). | Run `Get-Location` and `Get-ChildItem`. Fix the path. |
| `fetch("/api/messages")` gives 404 in local `npm start` | React dev server has no proxy for `/api`. | In the Docker dev stack, Nginx proxies `/api`. For local `npm start`, add `"proxy": "http://localhost:3001"` in `frontend/package.json`. |
| Browser console shows CORS error | Frontend called the backend URL from a different origin. | Use the relative `/api/messages` URL behind Nginx. |

---

# Part B — Backend containerization

## 6. Writing the backend Dockerfile

File: `backend/Dockerfile` (final hardened version)

```dockerfile
FROM node:22-alpine

WORKDIR /app

# Install production dependencies only
COPY package*.json ./
RUN npm ci --omit=dev

# Copy application files and assign ownership to node
COPY --chown=node:node . .

# Set production environment
ENV NODE_ENV=production

# Run as a non-root user
USER node

EXPOSE 3001

HEALTHCHECK --interval=60s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/messages').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "start"]
```

### What each instruction does

| Instruction | What it does | Why it matters |
|---|---|---|
| `FROM node:22-alpine` | Starts from a small Node.js 22 image (Alpine Linux). | Small base = smaller image, faster pull. Node 22 matches the project generation. |
| `WORKDIR /app` | Sets the working folder inside the image. | All later commands run in `/app`. |
| `COPY package*.json ./` | Copies `package.json` and `package-lock.json` first. | Separate layer. When source code changes, this layer is still cached. |
| `RUN npm ci --omit=dev` | Installs only the locked production dependencies. | `ci` = clean, repeatable install. `--omit=dev` skips test/build-only packages. |
| `COPY --chown=node:node . .` | Copies the rest of the source. Sets file owner to the `node` user. | Non-root user must be able to read the files. |
| `ENV NODE_ENV=production` | Sets an environment variable inside the image. | Many Node libraries switch to production mode. |
| `USER node` | Runs the app as the non-root `node` user. | If the app is compromised, the attacker has fewer rights. |
| `EXPOSE 3001` | Documents the port. Does **not** publish it. | Shows the port in `docker ps` and image metadata. |
| `HEALTHCHECK ...` | Runs a probe every 60s. Exit `0` = healthy, non-zero = unhealthy. | Compose can wait for `service_healthy`. |
| `CMD ["npm", "start"]` | Default command when the container starts. | Runs `node index.js` via the `start` script. |

### Build layer flow

```mermaid
flowchart TB
    L1["FROM node:22-alpine"] --> L2["WORKDIR /app"]
    L2 --> L3["COPY package*.json ./"]
    L3 --> L4["RUN npm ci --omit=dev<br/>(cached if lock file unchanged)"]
    L4 --> L5["COPY --chown=node:node . .<br/>(changes often)"]
    L5 --> L6["ENV NODE_ENV=production"]
    L6 --> L7["USER node"]
    L7 --> L8["EXPOSE 3001"]
    L8 --> L9["HEALTHCHECK"]
    L9 --> L10["CMD npm start"]
```

**How to read it:** Docker builds from top to bottom. It caches each layer. Put things that change **rarely** (package files, install) at the top. Put things that change **often** (source code) at the bottom. This makes rebuilds fast.

### Small concepts

- **Dockerfile:** a text file of instructions that build an image.
- **Base image:** the starting image. Here `node:22-alpine`.
- **Layer:** one step of the build. Docker reuses a layer when its input has not changed.
- **`npm ci` vs `npm install`:** `npm ci` reads the lock file exactly and deletes `node_modules` first. It is for automated builds. It needs a valid `package-lock.json`. `npm install` can change the lock file.
- **`EXPOSE` vs `-p`:** `EXPOSE` is documentation. `-p` actually opens a host port. You need `-p` to reach a container from Windows.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `npm ci can only install packages when your package.json and package-lock.json are in sync` | Lock file is missing or out of date. | Run `npm install` locally in `backend/`, then commit `package-lock.json`. Rebuild. |
| `COPY failed: file not found in build context` | Wrong build path, or file is in `.dockerignore`. | Check the path after `COPY`. Check `.dockerignore`. |
| `refused to connect` / network timeout during `npm ci` | Docker cannot reach the npm registry. | Check internet. Check proxy/VPN. Try `docker pull node:22-alpine` alone. |
| `docker build` is slow | Base image not pulled yet, or cache is cold. | First build always pulls the base image. Later builds use cache. |
| App fails with `EACCES` after `USER node` | App tries to write to a folder owned by root. | Run as root for a test to confirm. Then fix ownership with `--chown=node:node`, or write only to `/tmp`. |
| Container exits right away | App crashed on start. Check `docker logs`. | Look at logs. Common cause: missing env var, wrong port, syntax error. |

> **Think like an FDE:** Every line in the Dockerfile is either **correctness** (does the app run?) or **safety** (can it hurt us?). Name the reason for each line before you add it.

---

## 7. Creating `.dockerignore`

File: `backend/.dockerignore`

```text
node_modules
npm-debug.log
.env
.git
.gitignore
Dockerfile
README.md
coverage
```

File: `frontend/.dockerignore`

```text
node_modules
build
.git
.gitignore
.env
.env.*
npm-debug.log
coverage
```

### Build context diagram

```mermaid
flowchart LR
    SRC["backend/ folder"] --> FILTER{".dockerignore<br/>filter"}
    FILTER -->|excluded: node_modules, .env, .git| OUT["Not sent to builder"]
    FILTER -->|included: index.js, package*.json| CTX["Build context"]
    CTX --> BUILD["docker build"]
```

### What `.dockerignore` does

It excludes files and folders from the **build context**. The build context is the set of files Docker can see during `COPY` and `ADD`.

Benefits:

- Sends less data to the builder. Faster builds.
- Blocks local `node_modules` (Windows binaries!) from entering a Linux image.
- Blocks `.env`, secrets, and `.git` metadata from leaking into the image.

> **Never copy secrets into an image.** `.dockerignore` is a safety net, not a vault. In production, pass secrets at runtime (env vars, secret manager, mounted files).

### If it fails

| Problem | Cause | What to do |
|---|---|---|
| `node_modules` still in image | `.dockerignore` in wrong folder, or wrong name (`.dockerignore.txt`). | File must be named `.dockerignore` and sit next to the Dockerfile. |
| Build is slow and sends a huge context | `node_modules` or `build` not ignored. | Add them to `.dockerignore`. Look for "Sending build context" size in build output. |
| `.env` in image | No `.env` line in `.dockerignore`. | Add `.env` and `.env.*`. Rebuild. If the image was pushed, rotate the secrets. |
| Old frontend build served | Local `build/` copied, or `COPY` path wrong. | Keep `build` in `.dockerignore`. The Dockerfile builds fresh output. |

---

## 8. Building the backend Docker image

```powershell
docker build -t fde-backend:v1 ./backend
docker images
docker image inspect fde-backend:v1
```

### What the commands do

| Command | What it does |
|---|---|
| `docker build` | Builds an image from the Dockerfile in the given path. |
| `-t fde-backend:v1` | Tags the image: name `fde-backend`, tag `v1`. |
| `./backend` | The build context folder. |
| `docker images` | Lists local images with sizes. |
| `docker image inspect fde-backend:v1` | Prints full image metadata (env, cmd, ports, layers). |

### Small concept: image tags

Tags label image versions. `v1`, `v2`, `v3` identify builds. A tag is **mutable**: building again with `:v1` overwrites the old `:v1`. For real releases, prefer a content-based tag (commit SHA) or a digest (`@sha256:...`).

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `unable to prepare context: path "./backend" not found` | You are not in the project root. | `Get-Location`, then `cd` to the root. |
| `Cannot connect to the Docker daemon` | Docker Desktop is not running. | Start Docker Desktop. Wait for green. |
| Build succeeds but `docker images` has old tag | You built a different name/tag. | Check the `-t` value. Names are case-sensitive. |
| `no such image` on later `docker run` | Typo in the image name or tag. | Copy the exact name from `docker images`. |

---

## 9. Running the backend container

```powershell
docker run -d --name fde-backend-dev -p 3001:3001 fde-backend:v1
```

### What the command does

| Part | Meaning |
|---|---|
| `docker run` | Create a container from an image and start it. |
| `-d` | Detached mode. Runs in the background and gives the container ID. |
| `--name fde-backend-dev` | A readable container name. Must be unique. |
| `-p 3001:3001` | Publish host port `3001` to container port `3001`. |
| `fde-backend:v1` | The image to run. |

### Verify

```powershell
docker ps
docker logs fde-backend-dev
Invoke-RestMethod http://localhost:3001/messages
```

Expected output: `{"message":"..."}`. Logs show `Server running on http://localhost:3001`.

### Stop and remove

```powershell
docker stop fde-backend-dev
docker rm fde-backend-dev
```

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `port is already allocated` / `bind: address already in use` | Another process or container uses host port `3001`. | Find it: `netstat -ano | findstr :3001` or `docker ps`. Stop the other container, or use `-p 3002:3001`. |
| `Conflict. The container name "/fde-backend-dev" is already in use` | A container with that name exists (maybe stopped). | `docker rm fde-backend-dev` (or `docker rm -f` to stop and remove). |
| `docker ps` is empty right after `run` | Container crashed. | `docker ps -a` shows the exit code. `docker logs fde-backend-dev` shows why. |
| `Invoke-RestMethod` connection refused | Container not running, or port mapping wrong. | Check `docker ps` for `0.0.0.0:3001->3001/tcp`. |
| `Invoke-RestMethod` returns 404 | URL path wrong. | Backend route is `/messages`, not `/api/messages`. |

> **Think like an FDE:** When a container exits, always run `docker ps -a` and `docker logs <name>` first. The exit code tells you a lot: `0` = clean stop, `1` = app error, `137` = killed (often OOM or `docker kill`), `143` = SIGTERM.

---

## 10. Container port mapping

General syntax:

```powershell
docker run -d --name <container-name> -p <host-port>:<container-port> <image>
```

Project example:

```powershell
docker run -d --name fde-backend-dev -p 3001:3001 fde-backend:v1
```

### Mapping diagram

```mermaid
flowchart LR
    H["Windows host<br/>localhost:3001"] -->|"docker port mapping<br/>-p 3001:3001"| C["Container network namespace<br/>port 3001<br/>node index.js"]
```

- **Host port:** the port on Windows. You open this from your browser or `Invoke-RestMethod`.
- **Container port:** the port the app listens on inside the container.

### Small concept

Port publishing makes a container reachable from the host. Containers on the same Docker network can reach each other **without** publishing any host port. In production Compose, the backend has no `ports:` section, only the frontend has one.

### If it fails

| Problem | Cause | What to do |
|---|---|---|
| `-p 3001:3001` works, `-p 3001` does not | Docker treats a single number differently in some versions. | Always use `host:container`. In Compose, quote it: `"3001:3001"`. |
| Browser opens, connection hangs then fails | App listens on `127.0.0.1` inside the container, not `0.0.0.0`. | Express `app.listen(PORT)` listens on all interfaces by default. If you bind to `127.0.0.1`, it cannot be reached from outside the container. |
| Access from another container by `localhost:3001` fails | `localhost` is that container itself. | Use the service/container name on a shared network, e.g. `http://backend:3001`. |

---

# Part C — Docker networking and backend runtime

## 11. Inspecting containers and networking

```powershell
docker inspect fde-backend-dev
docker inspect fde-backend-dev --format '{{json .NetworkSettings.Networks}}'
docker port fde-backend-dev
docker logs fde-backend-dev
```

### What the commands do

| Command | What it does |
|---|---|
| `docker inspect` | Full JSON metadata: state, network, mounts, env, health. |
| `--format '{{json .NetworkSettings.Networks}}'` | Filters to just the networks block. Shows the IP and network name. |
| `docker port` | Shows published ports: `3001/tcp -> 0.0.0.0:3001`. |
| `docker logs` | Reads stdout/stderr of the container. Add `-f` to follow. |

### Small concept

Docker gives containers network interfaces and IPs. **Container IPs change** when containers are recreated. Never hardcode an IP. Use DNS names on a user-defined network.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `No such container` | Wrong name, or already removed. | `docker ps -a` to see real names. |
| `--format` shows empty or error | Field name wrong. | Use `docker inspect <name>` first. Copy the exact field path. Quote the template with single quotes. |
| `docker logs` shows nothing | App writes nothing, or logs went to a file. | Add a startup log line. Check app logging config. |

---

## 12. Creating a custom Docker bridge network

```powershell
docker network create fde-network
docker network ls
docker network inspect fde-network
```

Connect the existing backend container:

```powershell
docker network connect fde-network fde-backend-dev
```

### What the commands do

| Command | What it does |
|---|---|
| `docker network create fde-network` | Creates a user-defined bridge network. |
| `docker network ls` | Lists networks. You should see `fde-network`. |
| `docker network inspect fde-network` | Shows subnet, gateway, and connected containers. |
| `docker network connect fde-network fde-backend-dev` | Attaches a running container to the network. |

### Network diagram

```mermaid
flowchart TB
    subgraph HOST["Windows host"]
        subgraph BR["fde-network (user-defined bridge, Docker DNS)"]
            B["fde-backend-dev<br/>IP 172.18.0.2"]
            T["fde-network-test<br/>busybox"]
            F["frontend container<br/>nginx"]
        end
        H["Host port mappings"]
    end
    H --> B
    T -->|"wget http://fde-backend-dev:3001/messages"| B
    F -->|"proxy_pass http://backend:3001/"| B
```

### Small concept: bridge network

A bridge network connects containers on one Docker host. A **user-defined** bridge also adds **DNS**. Containers resolve each other by container name or network alias. The default `bridge` network does **not** give name resolution. That is a common trap.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `network with name fde-network already exists` | Created before. | Reuse it. Or `docker network rm fde-network` first (only when unused). |
| `Error response from daemon: container ... is not connected` | You tried to disconnect a container that is not on that network. | Check `docker network inspect fde-network`. |
| Name does not resolve from another container | Containers are on different networks, or you used the default `bridge`. | Put both containers on the same user-defined network. Recreate containers with `--network`. |
| `network has active endpoints` on remove | Containers are still connected. | Disconnect or remove the containers first. |

---

## 13. Container-to-container communication

A temporary BusyBox container is used to test the network.

```powershell
docker run -d --name fde-network-test --network fde-network busybox:1.36 sleep 3600
docker exec fde-network-test wget -qO- http://fde-backend-dev:3001/messages
```

### What the commands do

| Part | Meaning |
|---|---|
| `busybox:1.36` | Tiny Linux image with `wget`, `sh`, etc. |
| `--network fde-network` | Attaches the test container to our custom network. |
| `sleep 3600` | Keeps the container alive for one hour. |
| `docker exec` | Runs a command inside a running container. |
| `wget -qO-` | Quiet mode; prints the response body to the terminal. |

Expected output: `{"message":"..."}`.

### Small concept

The hostname `fde-backend-dev` resolves through Docker's embedded DNS because both containers share `fde-network`. Use names, not IPs.

### Cleanup

```powershell
docker rm -f fde-network-test
```

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `wget: bad address 'fde-backend-dev'` | Containers are not on the same network, or the backend container name is wrong. | `docker network inspect fde-network` and check both containers are listed. Check `docker ps -a`. |
| Connection refused | Backend app not listening, or wrong port. | `docker logs fde-backend-dev`. Check the app listens on `3001`. |
| `wget` hangs then times out | Firewall/security group/network isolation. | Confirm with `ping` or `nc` inside the busybox. Check network attachment. |
| `docker exec` says container not running | `sleep` ended, or container exited. | Re-run the busybox container. |

> **Think like an FDE:** Test **one hop at a time**. Host to backend. Then container to backend. Then frontend Nginx to backend. The first hop that fails tells you exactly where the problem is.

---

## 14. Docker health checks

Healthcheck added to the backend Dockerfile:

```dockerfile
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/messages').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
```

Build a new image:

```powershell
docker build -t fde-backend:v2 ./backend
```

Run with network and runtime settings:

```powershell
docker run -d `
  --name fde-backend-dev `
  --network fde-network `
  -p 3001:3001 `
  -e NODE_ENV=production `
  --restart unless-stopped `
  fde-backend:v2
```

Inspect health:

```powershell
docker ps
docker inspect fde-backend-dev --format '{{.State.Health.Status}}'
```

### Health state diagram

```mermaid
stateDiagram-v2
    [*] --> starting: container starts
    starting --> healthy: check passes (exit 0)
    starting --> unhealthy: retries exceeded before start_period ends
    healthy --> unhealthy: retries fail in a row
    unhealthy --> healthy: check passes again
    healthy --> [*]: docker stop
    unhealthy --> [*]: docker stop
```

### What the health-check options mean

| Option | Meaning |
|---|---|
| `--interval=60s` | Wait 60s between checks. |
| `--timeout=5s` | A check that takes longer than 5s fails. |
| `--start-period=10s` | Grace period at startup. Failures here do not count. |
| `--retries=3` | Three failures in a row mark the container unhealthy. |
| Exit code `0` | Healthy. |
| Non-zero exit | Unhealthy. |
| `127.0.0.1` in the check | Inside the container, `127.0.0.1` is the container itself. Correct for a self-check. |

### Small concept

**Running** means the main process is alive. **Healthy** means the app passed its probe. A container can be running and unhealthy. A health check does **not** fix the app. It only reports status. Compose can use that status to delay starting dependent services.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| Health is `unhealthy` | App not responding, or check command wrong. | Run the check manually: `docker exec fde-backend-dev node -e "fetch('http://127.0.0.1:3001/messages')..."`. Check logs. |
| Health stays `starting` forever | `start-period` too short, or check hangs. | Increase `start-period`. Check `--timeout`. |
| `HEALTHCHECK` not shown in `docker ps` | You built with the old image, or forgot to rebuild. | Rebuild with a new tag. `docker inspect` the `.Config.Healthcheck` field. |
| Node `fetch` not defined | Node version older than 18. | Use Node 18+ (project uses 22). Or use `http.get` in the check. |

---

## 15. Container restart policies

```powershell
docker run -d --restart unless-stopped --name fde-backend-dev fde-backend:v2
```

Compose equivalent:

```yaml
restart: unless-stopped
```

### Common restart policies

| Policy | Behavior |
|---|---|
| `no` | Do not restart. Default. |
| `on-failure` | Restart only on non-zero exit. Useful for one-off jobs. |
| `always` | Restart whenever it stops. Also restarts after Docker daemon restart. |
| `unless-stopped` | Restart, unless a user explicitly stopped it. Best for long-running services. |

### Small concept

Restart policies help with process crashes. They do not replace monitoring, health checks, alerts, or orchestration. A crash loop can also hide a bug. Look at logs, do not just rely on restarts.

### If it fails

| Problem | Cause | What to do |
|---|---|---|
| Container keeps restarting | App crashes on start. | `docker logs <name>`. Fix the root cause. Restart policy is not a fix. |
| Container does not restart after Docker Desktop restart | Policy is `no`, or container was manually stopped. | Use `unless-stopped`. `docker start <name>` after a manual stop. |
| `--restart` ignored | You used `docker run` without `-d`. | Restart policy works with detached containers. |

---

## 16. Setting environment variables

```powershell
docker run -d `
  --name fde-backend-dev `
  -e NODE_ENV=production `
  -p 3001:3001 `
  fde-backend:v2
```

Check configured environment:

```powershell
docker inspect fde-backend-dev --format '{{json .Config.Env}}'
```

Compose:

```yaml
environment:
  NODE_ENV: production
```

### What `-e` does

`-e KEY=value` sets an environment variable inside the container. The app reads it with `process.env.KEY`:

```javascript
console.log(process.env.NODE_ENV);
```

### Small concept

Environment variables separate **runtime config** from **code**. Same image, different settings per environment. Do not put passwords, API keys, or tokens in a Dockerfile, in Compose committed to Git, or in `docker run` history on a shared server. Use a secret manager or runtime secret injection.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `process.env.X` is undefined | Variable not set, or typo in name. | Check with `docker inspect ... --format '{{json .Config.Env}}'`. Env var names are case-sensitive. |
| App still in development mode | `ENV NODE_ENV=production` in Dockerfile is overridden by `-e NODE_ENV=development` or Compose. | Check precedence: `docker run -e` / Compose `environment` override the Dockerfile `ENV`. |
| Secret is visible in `docker inspect` | Secrets passed as plain env vars. | Acceptable for local dev only. For production, use Docker secrets, a vault, or mounted files. |

---

# Part D — Frontend containerization and Nginx

## 17. Writing the multi-stage frontend Dockerfile

File: `frontend/Dockerfile`

```dockerfile
# Stage 1: Build the React application
FROM node:20-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: Serve application using Nginx
FROM nginx:alpine

COPY --from=build /app/build /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
```

### Build stage vs runtime stage

```mermaid
flowchart LR
    subgraph S1["Stage 1: build (node:20-alpine)"]
        A["COPY package*.json"] --> B["RUN npm ci"] --> C["COPY . ."] --> D["RUN npm run build<br/>output: /app/build"]
    end
    subgraph S2["Stage 2: runtime (nginx:alpine)"]
        E["COPY --from=build /app/build<br/>-> /usr/share/nginx/html"]
        F["COPY nginx.conf<br/>-> /etc/nginx/conf.d/default.conf"]
    end
    D -->|"only static files copied"| E
    S1 -.->|"Node, npm, source, dev deps<br/>thrown away"| X["Not in final image"]
```

### What each part does

**Build stage**

| Instruction | What it does |
|---|---|
| `FROM node:20-alpine AS build` | Names a build stage with Node.js 20. |
| `WORKDIR /app` | Sets the working folder. |
| `COPY package*.json ./` | Copies package files first for caching. |
| `RUN npm ci` | Installs all deps needed to build. |
| `COPY . .` | Copies the React source. |
| `RUN npm run build` | Creates static production files in `/app/build`. |

**Runtime stage**

| Instruction | What it does |
|---|---|
| `FROM nginx:alpine` | Starts a fresh Nginx image. Nothing from stage 1 is here. |
| `COPY --from=build /app/build /usr/share/nginx/html` | Copies only the built static files. |
| `COPY nginx.conf /etc/nginx/conf.d/default.conf` | Replaces the default Nginx site with our config. |
| `EXPOSE 80` | Documents the Nginx port. |
| `CMD ["nginx", "-g", "daemon off;"]` | Runs Nginx in the foreground, so the container stays alive. |

### Small concept: multi-stage build

The final image keeps only what is needed at runtime. No Node, no npm, no source code, no dev dependencies. Result: smaller image, fewer vulnerabilities, faster startup.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `npm run build` fails: `react-scripts: not found` | `npm ci` skipped or deps missing. | Make sure `RUN npm ci` runs before `RUN npm run build`. |
| Build runs out of memory (`JavaScript heap out of memory`) | React build needs more memory than the default. | Increase memory in Docker Desktop. Or set `NODE_OPTIONS=--max-old-space-size=2048` for the build. |
| `COPY --from=build /app/build ...` not found | Build output path is wrong. `react-scripts` outputs `build/`. | Check `package.json` build script. Verify output path. |
| `nginx: [emerg] unknown directive` | `nginx.conf` is copied to the wrong place or has a syntax error. | Validate config: `nginx -t` inside the container. Path must be `/etc/nginx/conf.d/default.conf`. |
| `nginx` exits immediately | `daemon off;` missing, or config error. | Keep `CMD ["nginx", "-g", "daemon off;"]`. Check `docker logs`. |
| Build fails on Apple Silicon / ARM | `node:20-alpine` arm64 image uses different native deps. | `--platform linux/amd64` if needed. Not an issue on Windows x64 usually. |

---

## 18. Running the frontend container

```powershell
docker run -d `
  --name fde-frontend-dev `
  --network fde-network `
  -p 3000:80 `
  fde-frontend:v1
```

### Verify

```powershell
docker ps
docker logs fde-frontend-dev
```

Open: `http://localhost:3000`

### Port mapping diagram

```mermaid
flowchart LR
    B["Browser<br/>localhost:3000"] -->|"host port 3000"| N["Frontend container<br/>Nginx port 80"]
    N -->|"serve /usr/share/nginx/html"| R["React build files"]
```

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `localhost:3000` shows Nginx default page | Custom `nginx.conf` not copied. | Check Dockerfile line `COPY nginx.conf ...`. Rebuild. |
| Page loads but message shows `Error connecting to backend` | Nginx cannot reach backend hostname. | Confirm both containers are on the same network. Check `proxy_pass` target name. See section 20. |
| `502 Bad Gateway` | Nginx is up, backend name does not resolve or is down. | `docker ps`. `docker network inspect fde-network`. `docker logs fde-backend-dev`. |
| `404 Not Found` on page refresh | No `try_files` fallback for React routing. | Keep `try_files $uri $uri/ /index.html;`. |
| Port 3000 in use | Another app uses 3000. | Stop it, or map different host port: `-p 3001:80` (but 3001 is backend). Use `-p 3005:80`. |
| Container starts then exits | Nginx not in foreground. | Use `CMD ["nginx", "-g", "daemon off;"]`. |

---

## 19. Configuring Nginx as a reverse proxy

File: `frontend/nginx.conf`

```nginx
server {
    listen 80;
    server_name _;

    location /api/ {
        proxy_pass http://backend:3001/;

        proxy_http_version 1.1;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        root /usr/share/nginx/html;
        index index.html;
        try_files $uri $uri/ /index.html;
    }
}
```

### Request routing diagram (path rewrite)

```mermaid
flowchart LR
    A["Browser<br/>GET /api/messages"] --> B{"Nginx<br/>location match"}
    B -->|"location /api/"| C["proxy_pass<br/>http://backend:3001/"]
    B -->|"location /"| D["Static files<br/>try_files ... /index.html"]
    C --> E["Backend receives<br/>GET /messages"]
    E --> F["200 JSON"]
    D --> G["React index.html"]
```

### What the configuration does

| Line | Meaning |
|---|---|
| `listen 80;` | Nginx listens on port 80 inside the container. |
| `server_name _;` | Catch-all. Accepts any host name. |
| `location /api/ { ... }` | Matches every URL that starts with `/api/`. |
| `proxy_pass http://backend:3001/;` | Forward to the `backend` service on port 3001. The trailing `/` strips the `/api/` prefix. |
| `proxy_http_version 1.1;` | Use HTTP/1.1 to the backend. Needed for keep-alive. |
| `proxy_set_header Host $host;` | Send the original Host header. |
| `proxy_set_header X-Real-IP $remote_addr;` | Send the real client IP. |
| `proxy_set_header X-Forwarded-For ...;` | Send the proxy chain. Used by backend logging. |
| `proxy_set_header X-Forwarded-Proto $scheme;` | Send the original scheme (http/https). |
| `location / { ... }` | Handles all other paths. |
| `root /usr/share/nginx/html;` | Serve static files from the copied build folder. |
| `index index.html;` | Default file. |
| `try_files $uri $uri/ /index.html;` | Serve the file if it exists; otherwise send `index.html` (React router fallback). |

### Important `proxy_pass` path behavior

With `location /api/` and `proxy_pass http://backend:3001/;` (trailing slash), Nginx **replaces** the `/api/` prefix with `/`.

| Browser request | Backend receives |
|---|---|
| `/api/messages` | `/messages` |
| `/api/health` | `/health` |
| `/api/messages?x=1` | `/messages?x=1` |

If you remove the trailing slash in `proxy_pass`, Nginx forwards the **full** path: `/api/messages`. Then the backend must have an `/api/messages` route. The backend only has `/messages`. So the trailing slash matters here.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `502 Bad Gateway` | `backend:3001` does not resolve, or backend container is down. | Check both containers share a network. Check backend health. Check DNS name (`backend` = Compose service name or container name). |
| `504 Gateway Timeout` | Backend slow or unreachable. | Check backend logs. Check network. Add `proxy_read_timeout` if needed. |
| `404` on `/api/messages` | Trailing slash missing on `proxy_pass`, so backend gets `/api/messages`. | Add the trailing slash in `proxy_pass`. |
| `404` on `/api/messages` with trailing slash | Backend route changed or app crashed. | Test directly: `docker exec fde-backend-dev wget -qO- http://127.0.0.1:3001/messages`. |
| `connect() failed (111: Connection refused)` in Nginx logs | Backend not listening on 3001 or wrong container. | Fix backend. Check `docker logs`. |
| `host not found in upstream "backend"` | Nginx started before backend DNS existed, or wrong name. In manual `docker run`, container name `fde-backend-dev` was used previously. | Use the right name on the shared network. With Compose, Nginx resolves `backend` lazily. If Nginx starts before the backend, use `depends_on` with health condition (prod) or restart frontend after backend. |
| `route not found` when Nginx uses old container name | `nginx.conf` still points to `fde-backend-dev` but Compose created `backend`. | Keep `proxy_pass http://backend:3001/;` for Compose. For manual runs, create an alias or run backend with `--network-alias backend`. |

> **Think like an FDE:** `502` means "the proxy is fine, the upstream failed". `404` means "the route is wrong". `500` means "the app crashed". Learn these three first. They cover most container web failures.

---

## 20. Connecting React frontend with Node.js backend

In `frontend/src/App.js`:

```javascript
const fetchMessage = useCallback(async () => {
  setLoading(true);
  try {
    const res = await fetch("/api/messages");
    const data = await res.json();
    setMessage(data.message);
    setBgColor(getRandomColor());
  } catch {
    setMessage("⚠️ Error connecting to backend!");
  } finally {
    setLoading(false);
  }
}, []);
```

### Why a relative URL?

- The browser sends the request to the **same origin** that served the React app.
- Nginx receives `/api/messages`.
- Nginx forwards it to the backend container as `/messages`.
- The browser never needs the backend container name or IP.

### Small concept: reverse proxy

A reverse proxy receives client requests and forwards them to an upstream service. Here Nginx does two jobs: static file server for React, and reverse proxy for the API. This also avoids CORS issues.

### If it fails

| Problem | Cause | What to do |
|---|---|---|
| Error message shown, network tab shows `404` | Nginx route missing or wrong. | Check `nginx.conf`. Rebuild frontend image. |
| Error message shown, network tab `net::ERR_CONNECTION_REFUSED` | Wrong host/port in the URL. | URL must be relative `/api/messages`, not `http://localhost:3001/...`. |
| Error message shown, network tab `502` | Backend down. | See section 19 errors. |
| Works in browser, fails in prod | Frontend image built with old code. | Rebuild frontend image after code change. Images are immutable snapshots. |

---

## 21. Implementing API routing through Nginx

The frontend Dockerfile runtime stage copies the custom config:

```dockerfile
FROM nginx:alpine

COPY --from=build /app/build /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
```

Build the updated image:

```powershell
docker build -t fde-frontend:v2 ./frontend
```

Replace the old container:

```powershell
docker rm -f fde-frontend-dev
docker run -d `
  --name fde-frontend-dev `
  --network fde-network `
  -p 3000:80 `
  fde-frontend:v2
```

Test the full path:

```powershell
Invoke-RestMethod http://localhost:3000/api/messages
```

Open: `http://localhost:3000`

### Small concept

One browser entry point. Two separate containers. Browser uses one origin. In production Compose, the backend is not published to the host, so the browser cannot bypass Nginx.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `docker run` says name in use | Old container still exists. | `docker rm -f fde-frontend-dev` first. |
| `Invoke-RestMethod http://localhost:3000/api/messages` gives 502 | Backend not on the same network, or Dockerfile still has old `nginx.conf` with old backend name. | Check network. Check `nginx.conf` in the image: `docker run --rm --entrypoint cat fde-frontend:v2 /etc/nginx/conf.d/default.conf`. |
| Frontend shows old version | Browser cache, or old image. | Hard refresh (Ctrl+F5). Check image tag in `docker ps`. Rebuild. |

---

# Part E — Docker Compose

## 22. Docker Compose fundamentals

Compose defines and runs a multi-container app from one YAML file.

### Lifecycle diagram

```mermaid
stateDiagram-v2
    [*] --> Validating: docker compose config
    Validating --> BuildingOrPulling: up -d
    BuildingOrPulling --> Running: containers started
    Running --> Recreating: up -d --force-recreate
    Recreating --> Running
    Running --> Stopped: down
    Stopped --> [*]
    note right of Running: ps, logs, exec work here
```

### Useful commands

```powershell
docker compose version
docker compose -f docker-compose.dev.yml config
docker compose -f docker-compose.dev.yml ps
docker compose -f docker-compose.dev.yml logs
docker compose -f docker-compose.dev.yml down
```

### What each command does

| Command | What it does |
|---|---|
| `docker compose version` | Shows Compose version. Requires v2. |
| `config` | Validates the YAML and prints the final merged config. Does not start anything. |
| `ps` | Lists services in this Compose project and their state. |
| `logs` | Shows logs from all services. Add `-f` to follow, or a service name to filter. |
| `down` | Stops and removes containers and Compose-created networks. Keeps named volumes by default. |
| `up -d` | Creates the network and starts the services in the background. |
| `up -d --build` | Builds images before starting. |
| `up -d --force-recreate` | Recreates containers even if config did not change. |
| `exec backend sh` | Opens a shell in the running backend service. |
| `restart frontend` | Restarts one service. |

### Small concept

Instead of many long `docker run` commands, Compose describes services, network, ports, env, dependencies, and limits in one file. It also names the project. The default project name is the folder name. Resources are prefixed with it.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `no configuration file provided: not found` | Wrong `-f` path or wrong folder. | Run from project root. Check the file name. |
| `services.backend Additional property ... is not allowed` | Typo in YAML key, or indentation wrong. | Run `config` to find the line. YAML uses spaces, not tabs. |
| `docker compose` unknown command | Compose v1 installed. | Install Docker Desktop (has v2). Use `docker compose` (space). |
| Containers from an old manual run conflict on ports | Manual containers still running. | `docker ps -a`. Remove them: `docker rm -f <name>`. Then `compose up`. |

---

## 23. Creating the development Compose file

File: `docker-compose.dev.yml`

```yaml
services:
  backend:
    image: fde-backend:v2
    container_name: fde-backend-dev
    ports:
      - "3001:3001"
    environment:
      NODE_ENV: development
    restart: unless-stopped
    networks:
      - fde-network

  frontend:
    image: fde-frontend:v2
    container_name: fde-frontend-dev
    ports:
      - "3000:80"
    depends_on:
      - backend
    restart: unless-stopped
    networks:
      - fde-network

networks:
  fde-network:
    driver: bridge
```

### Validate and run

```powershell
docker compose -f docker-compose.dev.yml config
docker compose -f docker-compose.dev.yml up -d
docker compose -f docker-compose.dev.yml ps
docker compose -f docker-compose.dev.yml logs
```

### Stop the stack

```powershell
docker compose -f docker-compose.dev.yml down
```

### Compose concept map

```mermaid
flowchart TB
    CFG["docker-compose.dev.yml"] --> S1["service: backend<br/>image fde-backend:v2<br/>ports 3001:3001"]
    CFG --> S2["service: frontend<br/>image fde-frontend:v2<br/>ports 3000:80"]
    CFG --> N1["network: fde-network<br/>driver bridge"]
    S1 --> N1
    S2 --> N1
    S2 -->|depends_on| S1
```

### What the keys mean

| Key | Meaning |
|---|---|
| `services:` | The application containers. |
| `image:` | Image to use. Compose does not build unless you add `build:`. |
| `container_name:` | Fixed container name. If omitted, Compose generates `<project>-<service>-1`. Fixed names can block scaling, so use them only for local dev convenience. |
| `ports:` | Host to container port mapping. Always quote `"3000:80"`. |
| `environment:` | Runtime environment variables. |
| `depends_on:` (short) | Start order only. Does **not** wait for health. |
| `networks:` | Attach service to a network. |
| `restart:` | Restart behavior. |
| Top-level `networks:` | Defines the network. If omitted, Compose creates a default network. |

### Compose DNS

Compose services on the same network reach each other by **service name**. A service named `backend` is reachable as `backend`. This is why `proxy_pass http://backend:3001/;` works in Compose. Compose also creates a project-scoped default network if you do not define one. Its name is prefixed with the project name, e.g. `react-node-docker-demo_default`.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `pull access denied for fde-backend` | Image `fde-backend:v2` not built locally. Compose tries to pull. | Build it first: `docker build -t fde-backend:v2 ./backend`. |
| Frontend starts, backend not ready yet | `depends_on` short form does not wait for health. | In dev this may show one error on first load. Click Refresh. For strict ordering use prod-style health condition. |
| Nginx `host not found in upstream "backend"` | Nginx started before backend container existed, or Nginx not on same network. | Wait for backend. If it persists, check network and `docker compose ps`. |
| `ports` already in use | Manual containers on 3000/3001. | `docker ps`, remove the manual containers. |
| Stack was started before; new `up` says unchanged | Config and containers are the same. | Normal. Use `--force-recreate` after rebuilding an image with the same tag. |

> **Think like an FDE:** Rebuilding an image with the same tag does not update a running container. Compose sees the same config. Always run `up -d --force-recreate` (or use new tags) after a rebuild.

---

## 24. Development vs production environments

Two files:

```text
docker-compose.dev.yml
docker-compose.prod.yml
```

### Comparison

| Area | Development (dev) | Production-like (prod) |
|---|---|---|
| Backend host port | `3001:3001` published | Not published. Internal only. |
| Frontend host port | `3000:80` | `8080:80` |
| Backend `NODE_ENV` | `development` | `production` |
| Backend image | `fde-backend:v2` | `fde-backend:v3` (non-root + healthcheck) |
| Frontend image | `fde-frontend:v2` | `fde-frontend:v3` (proxy to `backend`) |
| Backend readiness | `depends_on` short form | `condition: service_healthy` |
| Network name | `fde-network` | `app-network` |
| Resource limits | none | `mem_limit` + `cpus` |
| Log rotation | default | `local` driver, 10m x 3 |

Separate files make environment differences explicit. Keep images and config matched to the environment. Do not deploy an image built for the wrong environment.

### If it fails

| Problem | Cause | What to do |
|---|---|---|
| `compose up prod` says "port 3001 in use" | Dev stack still running. | `docker compose -f docker-compose.dev.yml down` first. |
| Dev and prod containers both exist | Different `container_name`? Dev uses fixed names; prod uses generated names. | Check `docker ps -a`. Run `down` for the old stack. |
| Prod frontend cannot reach backend | Prod network `app-network` is separate from dev `fde-network`. | Use prod `up` for the whole stack. Do not mix containers across stacks. |
| Image tag missing | Built only v2, prod wants v3. | Build both images with the tag prod expects. |

---

## 25. Creating the production Compose file

File: `docker-compose.prod.yml`

```yaml
services:
  backend:
    image: fde-backend:v3
    environment:
      NODE_ENV: production
    restart: unless-stopped

    healthcheck:
      test:
        - CMD
        - node
        - -e
        - "fetch('http://127.0.0.1:3001/messages').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
      interval: 60s
      timeout: 5s
      retries: 3
      start_period: 10s

    networks:
      - app-network

    mem_limit: 512m
    cpus: 0.5

    logging:
      driver: local
      options:
        max-size: "10m"
        max-file: "3"

  frontend:
    image: fde-frontend:v3
    ports:
      - "8080:80"
    restart: unless-stopped

    depends_on:
      backend:
        condition: service_healthy

    healthcheck:
      test:
        - CMD
        - wget
        - -q
        - -O
        - /dev/null
        - http://127.0.0.1/
      interval: 60s
      timeout: 5s
      retries: 3

    networks:
      - app-network

    mem_limit: 256m
    cpus: 0.5

    logging:
      driver: local
      options:
        max-size: "10m"
        max-file: "3"

networks:
  app-network:
    driver: bridge
```

### Important production Nginx change

For the Compose network, Nginx uses the **service name**:

```nginx
proxy_pass http://backend:3001/;
```

The production service is named `backend`. The frontend container and backend service share `app-network`. Compose DNS resolves `backend`.

### Build the updated frontend image

```powershell
docker build -t fde-frontend:v3 ./frontend
```

### Validate and launch

Stop the dev stack first:

```powershell
docker compose -f docker-compose.dev.yml down
```

Validate:

```powershell
docker compose -f docker-compose.prod.yml config
```

Start:

```powershell
docker compose -f docker-compose.prod.yml up -d
```

Verify:

```powershell
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs
```

Test the frontend and proxied API:

```powershell
Invoke-RestMethod http://localhost:8080/api/messages
```

Open: `http://localhost:8080`

### Dependency startup diagram

```mermaid
flowchart TB
    A["compose up -d"] --> B["start backend container"]
    B --> C{"healthcheck<br/>status healthy?"}
    C -->|"yes after start_period and checks"| D["start frontend container"]
    C -->|"no after retries"| E["backend marked unhealthy<br/>frontend not started"]
    D --> F["frontend healthy"]
```

### Small concept

This is a **production-like local stack**, not yet a cloud deployment. It shows production-style settings on the local Docker host. Publishing images to a registry and deploying to a cloud VM (for example AWS EC2) are later stages.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `service "backend" depends on undefined service backend` | YAML indentation wrong under `depends_on`. | Run `config`. Fix indentation. |
| Frontend never starts, backend is `unhealthy` | Backend health check fails. | `docker inspect fde-backend-1 --format '{{json .State.Health}}'`. Read the last log output of the check. |
| `image fde-backend:v3 not found` | Image not built. | `docker build -t fde-backend:v3 ./backend`. |
| `port 8080 already in use` | Another process uses 8080. | Stop it, or change host port to e.g. `"8081:80"`. |
| `compose ps` shows `exited (1)` | App crash. | `docker compose -f docker-compose.prod.yml logs backend`. |
| `wget` healthcheck fails in frontend | Nginx busy, or check path wrong. Or image has no `wget`. | `nginx:alpine` includes BusyBox `wget`. Test: `docker exec <frontend> wget -q -O /dev/null http://127.0.0.1/`. |
| Backend unreachable from frontend by service name | Containers on different networks, or backend started outside Compose with a different name. | `docker inspect` both containers. Ensure both show `app-network`. |

---

## 26. Service dependencies and health checks

```yaml
depends_on:
  backend:
    condition: service_healthy
```

### What it means

Compose waits for the backend health check to report `healthy` before it starts the frontend.

### Important distinctions

- `depends_on` short syntax = start order only. No health wait.
- `depends_on` with `condition: service_healthy` = wait for the dependency's health check.
- Neither form guarantees the backend stays healthy forever.
- Apps must still handle temporary failures and retry when it makes sense.
- `depends_on` does not automatically restart the frontend if the backend later dies.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `condition: service_healthy` has no effect | Dependency has no `healthcheck:` defined. | Add a healthcheck block to the backend service (or rely on the image HEALTHCHECK). |
| Compose waits forever | Health check never passes. | Check `docker inspect <backend> --format '{{json .State.Health}}'`. Fix the check or the app. |
| `docker compose up` says `dependency failed to start: container ... is unhealthy` | Backend never became healthy within retries. | Fix backend. Do not remove the health condition to "hide" the failure. |

> **Think like an FDE:** Never remove a health gate just to make the stack start. Find out why the health check failed. Hiding the check hides the outage.

---

## 27. Container resource limits

Backend:

```yaml
mem_limit: 512m
cpus: 0.5
```

Frontend:

```yaml
mem_limit: 256m
cpus: 0.5
```

### What they do

- `mem_limit` = memory limit for the container. Exceeding it can trigger an OOM kill (exit code `137`).
- `cpus` = CPU quota. `0.5` = at most half of one CPU core.

### How to choose values

Look at real usage first: `docker stats`. Load test. Set limits slightly above normal peak. Do not copy numbers blindly. Too low causes OOM kills and throttling. Too high gives no protection.

### If it fails

| Problem | Cause | What to do |
|---|---|---|
| Container exits with `137` | OOM kill (memory limit too low) or manual `docker kill`. | Check `docker inspect <name> --format '{{.State.OOMKilled}}'`. Raise `mem_limit` or fix a memory leak. |
| App slow under load | CPU limit too low (throttling). | Raise `cpus`, or optimize the app. |
| `Invalid value for mem_limit` | Wrong unit or format. | Use `512m`, `1g`, etc. |
| `docker compose config` warns about `mem_limit` | Older Compose versions prefer `deploy.resources.limits`. | Both work in local Compose v2. Use `deploy.resources.limits` if your target platform requires it. |

---

## 28. Container log rotation

```yaml
logging:
  driver: local
  options:
    max-size: "10m"
    max-file: "3"
```

### What it does

| Key | Meaning |
|---|---|
| `driver: local` | Docker's local logging driver. Writes log files to disk. |
| `max-size: "10m"` | Rotate when the file reaches about 10 MB. |
| `max-file: "3"` | Keep at most 3 rotated files. |

### Small concept

Without limits, logs can fill the disk. `docker logs` reads the container's stdout/stderr. A full disk can stop Docker. In production, also plan central collection, access, and alerting.

### If it fails

| Problem | Cause | What to do |
|---|---|---|
| Disk still fills | A container has no logging config. | Set limits on every service. Check `docker system df`. |
| Logs missing after rotation | Old files were rotated out. | Expected. Use a central log system if you need history. |
| `docker logs` shows old log driver warning | Container created with a different driver. | Recreate the container to apply new logging config. |

---

# Part F — Security and image inspection

## 29. Running the backend as a non-root user

Final backend Dockerfile (built as `fde-backend:v3`):

```dockerfile
FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY --chown=node:node . .

ENV NODE_ENV=production

USER node

EXPOSE 3001

HEALTHCHECK --interval=60s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/messages').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "start"]
```

### Build and deploy

```powershell
docker build -t fde-backend:v3 ./backend
docker compose -f docker-compose.prod.yml up -d --force-recreate
```

### Verify the runtime user

```powershell
docker compose -f docker-compose.prod.yml exec backend whoami
```

Expected output: `node`

### Small concept: least privilege

A process should have only the permissions it needs. Running as non-root reduces the impact of a container compromise. It is one layer of defense, not a full security solution.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `whoami` prints `root` | `USER node` missing, or old image still in use. | Check Dockerfile. Rebuild with a new tag. `up -d --force-recreate`. |
| App cannot write files | Files owned by root after `USER node`. | Use `COPY --chown=node:node`. Or write only to `/tmp`, which is writable. |
| `npm start` cannot find files | `WORKDIR` or copy path wrong. | Check `COPY` paths. |
| `docker compose exec` says service not running | Container crashed or wrong service name. | `compose ps`. Check logs. |

> **Think like an FDE:** Security changes can break the app. Test the app after every hardening change. A secure service that does not run is still an outage.

---

## 30. Production Docker image inspection

```powershell
docker image ls fde-backend
docker image ls fde-frontend
docker image inspect fde-backend:v3
docker image inspect fde-frontend:v3
```

### What to inspect

- Image tags and IDs.
- Image size.
- Base image details.
- Exposed ports.
- Default command and entrypoint.
- Environment configuration.
- Healthcheck metadata.
- User (`Config.User`) should be `node`, not empty/root.

### Useful filtered commands

```powershell
docker image inspect fde-backend:v3 --format '{{.Config.User}}'
docker image ls --format "table {{.Repository}}\t{{.Tag}}\t{{.Size}}"
```

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `No such image` | Wrong tag. | `docker image ls` to see real tags. |
| Size is much larger than expected | Build tools in final image, or `node_modules` copied from host. | Check `docker history`. Use multi-stage build. Check `.dockerignore`. |
| `Config.User` is empty | `USER` not set. | Add `USER node`. Rebuild. |

---

## 31. Docker image layer analysis

```powershell
docker history fde-backend:v3
docker history fde-frontend:v3
```

### What the command does

Shows the build steps and the size of each layer.

### What to look for

- Large layers.
- Unnecessary copied files.
- Build dependencies in the runtime image.
- Repeated or inefficient build steps.
- Whether multi-stage keeps Node tools out of the frontend image.

### Small concept

Layer caching speeds up builds. Copy package manifests and install deps **before** copying changing source code. Then code-only changes reuse the dependency cache.

### If it fails

| Problem | Cause | What to do |
|---|---|---|
| `docker history` shows a huge `COPY . .` layer | Build context too big (`node_modules`, `build`). | Fix `.dockerignore`. Rebuild. |
| Layers show `missing` commands | Commands used `<<` heredoc or buildx masked commands. | Normal for buildkit. Size still shows. |
| Cache not reused after code change | Something above the code copy changed. | Put `COPY . .` after dependency install. |

---

## 32. Docker Scout vulnerability scanning — optional next step

> **Session status:** Image scanning was identified as the next activity, but it was not confirmed as completed. Use these commands when you continue.

Check availability:

```powershell
docker scout version
```

Scan the backend image:

```powershell
docker scout quickview fde-backend:v3
docker scout cves fde-backend:v3
```

Scan the frontend image:

```powershell
docker scout quickview fde-frontend:v3
docker scout cves fde-frontend:v3
```

### What these commands do

| Command | What it does |
|---|---|
| `docker scout version` | Shows the installed Scout plugin version. |
| `docker scout quickview` | High-level security summary of the image. |
| `docker scout cves` | Lists known vulnerabilities in image components. |

### How to read results

- **Critical / High:** investigate and prioritize.
- **Medium:** assess exploitability, exposure, and available fixes.
- **Low:** track and fix by risk.

Do not blindly upgrade packages to clear findings. Find the affected package, the fixed version, the impact, and compatibility before changing the image.

If Scout is not available, use another scanner such as Trivy with its current install steps.

### If it fails

| Error | Cause | What to do |
|---|---|---|
| `docker: 'scout' is not a docker command` | Scout plugin not installed. | Update Docker Desktop. Or use Trivy. |
| `unauthorized` / login required | Scout needs Docker Hub login. | `docker login`, then retry. |
| Scan takes long or times out | Large image or network issue. | Scan one image. Check network. |

---

# Part G — Troubleshooting playbook (FDE table)

## 33. Quick triage flow

```mermaid
flowchart TD
    S["Problem"] --> Q1{"Container running?<br/>docker ps"}
    Q1 -->|"no"| A1["docker ps -a<br/>read exit code<br/>docker logs"]
    Q1 -->|"yes"| Q2{"Healthy?<br/>docker inspect .State.Health"}
    Q2 -->|"no"| A2["Run health check manually<br/>check app logs"]
    Q2 -->|"yes"| Q3{"Reachable from host?<br/>Invoke-RestMethod"}
    Q3 -->|"no"| A3["Check -p mapping<br/>docker port<br/>app listens on 0.0.0.0"]
    Q3 -->|"yes"| Q4{"Reachable from frontend?<br/>502 or DNS error?"}
    Q4 -->|"yes"| A4["Same network?<br/>correct service name?<br/>port 3001?"]
    Q4 -->|"no"| Q5{"Wrong route? 404"}
    Q5 -->|"yes"| A5["Check nginx location<br/>trailing slash on proxy_pass"]
    Q5 -->|"no"| A6["Check browser console<br/>check React fetch URL"]
```

## 34. Most common errors and fixes

| Symptom | Likely cause | First action |
|---|---|---|
| Docker command not found | Docker Desktop not running or not installed | Start Docker Desktop. Reopen terminal. |
| Container exits immediately | App crash on start | `docker logs <name>` |
| Port already allocated | Another container/process uses the port | `docker ps`, stop it, or change host port |
| Name already in use | Old container exists | `docker rm -f <name>` |
| `502 Bad Gateway` | Nginx cannot reach backend | Check same network + backend name + backend up |
| `404` on API call | Wrong `proxy_pass` trailing slash or route | Fix Nginx config, rebuild frontend |
| `wget: bad address` | Containers not on same network | `docker network inspect`, recreate with right network |
| Health stays unhealthy | App not responding or check wrong | Run check manually inside container |
| `unhealthy` blocks frontend start | `depends_on` health gate | Fix backend; do not remove the gate |
| Exit code 137 | OOM or killed | Check `OOMKilled`, raise `mem_limit` |
| Image not found in Compose | Image not built locally | `docker build -t name:tag ./folder` |
| Changed code not visible | Old container or old image tag | Rebuild image, `up -d --force-recreate`, hard refresh browser |
| Disk full | Old images, build cache, logs | `docker system df`, prune with care, add log rotation |
| Stale DNS after recreate | Nginx cached old upstream | Recreate frontend too; Compose DNS resolves service name at request time |
| Secret visible in image | `.env` copied or env baked in | Remove from Dockerfile, use `.dockerignore`, rotate secret |

## 35. FDE delivery checklist

Use this before you say "it is done":

- [ ] `docker version` shows client and server.
- [ ] Both images build from a clean context (no secrets, no `node_modules`).
- [ ] Backend image runs as `node` (`Config.User`), not root.
- [ ] Backend responds on its direct URL in dev.
- [ ] Frontend page loads on the host port.
- [ ] `/api/messages` through Nginx returns JSON, not 302/404/502.
- [ ] Browser refresh works on any path (React fallback).
- [ ] `docker ps` shows all containers `healthy` (prod).
- [ ] Prod stack exposes only the frontend host port.
- [ ] Logs are readable and rotated.
- [ ] `docker compose down` stops everything cleanly.
- [ ] A second `compose up` works from zero (no manual steps needed).
- [ ] You can explain each error table entry from memory.

> **Think like an FDE:** A handover is not a list of commands. It is a **repeatable runbook**, a **diagram**, and a **failure table**. If someone else cannot bring the stack up from your notes alone, the work is not finished.

---

# Part H — Quick reference

## 36. Important Docker commands — quick revision

| Task | Command |
|---|---|
| Check Docker CLI | `docker --version` |
| Check Compose | `docker compose version` |
| Check client + engine | `docker version` |
| Engine details | `docker info` |
| List running containers | `docker ps` |
| List all containers | `docker ps -a` |
| List images | `docker images` |
| Build an image | `docker build -t name:tag .` |
| Run a container | `docker run -d --name name image` |
| Publish a port | `docker run -p host:container image` |
| View logs | `docker logs container-name` |
| Follow logs | `docker logs -f container-name` |
| Execute inside container | `docker exec -it container-name sh` |
| Inspect a container | `docker inspect container-name` |
| Stop a container | `docker stop container-name` |
| Remove a container | `docker rm container-name` |
| Force remove | `docker rm -f container-name` |
| List networks | `docker network ls` |
| Inspect a network | `docker network inspect network-name` |
| Create a network | `docker network create network-name` |
| Connect container to network | `docker network connect network-name container-name` |
| Port mapping | `docker port container-name` |
| Resource usage | `docker stats` |
| Disk usage | `docker system df` |
| Remove unused images | `docker image prune` |
| Remove unused resources | `docker system prune` |
| Image layers/history | `docker history image:tag` |
| Validate Compose file | `docker compose -f file.yml config` |
| Start Compose stack | `docker compose -f file.yml up -d` |
| Build and start | `docker compose -f file.yml up -d --build` |
| List Compose services | `docker compose -f file.yml ps` |
| View Compose logs | `docker compose -f file.yml logs` |
| Shell into a service | `docker compose -f file.yml exec backend sh` |
| Stop Compose stack | `docker compose -f file.yml down` |
| Recreate Compose containers | `docker compose -f file.yml up -d --force-recreate` |
| Scan image (optional) | `docker scout quickview image:tag` |

---

## 37. Key concepts learned

1. **Image:** packaged, read-only template for containers.
2. **Container:** isolated runtime instance created from an image.
3. **Dockerfile:** instructions to build an image.
4. **Build context:** files available to the builder during `docker build`.
5. **`.dockerignore`:** excludes files from the build context.
6. **Layer caching:** reuses unchanged layers to speed up builds.
7. **Port publishing:** makes a container port reachable through a host port.
8. **Bridge network:** lets containers on the same Docker network talk to each other.
9. **Docker DNS:** resolves container/service names on user-defined networks.
10. **Health check:** reports whether the app probe passes.
11. **Restart policy:** defines what Docker does when a container stops.
12. **Environment variable:** runtime config, separate from code.
13. **Multi-stage build:** keeps build tools out of the final image.
14. **Reverse proxy:** receives client requests and forwards them to an upstream.
15. **Docker Compose:** manages a multi-container app from one YAML file.
16. **Service dependency:** start order, and with health condition, readiness gate.
17. **Resource limit:** caps container CPU or memory.
18. **Log rotation:** limits log file size and count.
19. **Non-root execution:** reduces process privileges.
20. **Image scanning:** finds known vulnerabilities in image components.
21. **Exit code 137:** container killed, often OOM or `docker kill`.
22. **`--force-recreate`:** applies a rebuilt same-tag image to existing containers.
23. **Project-scoped network:** Compose names networks with the project prefix.
24. **Mutable tag:** rebuilding `:v1` replaces the old `:v1`; use digests for immutability.

---

## 38. Final architecture

```mermaid
flowchart LR
    Browser["User Browser"] -->|"localhost:8080"| Nginx["Frontend Container<br/>Nginx + React static build"]
    Nginx -->|"/api/* forwarded to backend:3001"| Backend["Backend Container<br/>Node.js + Express"]
    Backend --> API["GET /messages"]
    API --> Backend
    Backend --> Nginx
    Nginx --> Browser
    subgraph DockerNetwork["Compose network: app-network"]
        Nginx
        Backend
    end
```

**Final local production-like request path:**

```text
Browser
  -> http://localhost:8080
  -> Frontend container (Nginx)
  -> /api/messages
  -> backend:3001/messages
  -> Express API response
  -> Nginx
  -> Browser
```

**Important deployment distinction:** This production Compose setup still runs on local Docker Desktop. Publishing images to a registry and deploying the stack to a cloud VM (for example AWS EC2) are separate next stages.

```mermaid
flowchart LR
    A["Local build<br/>fde-backend:v3<br/>fde-frontend:v3"] --> B["Optional: docker tag + push<br/>to a registry"]
    B --> C["Cloud VM pulls images<br/>runs docker compose"]
    C --> D["Reverse proxy / TLS<br/>security groups / monitoring"]
```

**Next stages (not done yet):** registry push, VM deploy, TLS termination, domain name, CI pipeline, monitoring and alerts.
