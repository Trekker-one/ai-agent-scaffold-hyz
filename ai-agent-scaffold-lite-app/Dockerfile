# Build from the repository root:
# docker build -f ai-agent-scaffold-lite-app/Dockerfile -t ai-agent-scaffold-lite:local .
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /workspace

# Copy source only. .dockerignore excludes local credentials and build output.
COPY pom.xml ./
COPY ai-agent-scaffold-lite-api/ ai-agent-scaffold-lite-api/
COPY ai-agent-scaffold-lite-types/ ai-agent-scaffold-lite-types/
COPY ai-agent-scaffold-lite-domain/ ai-agent-scaffold-lite-domain/
COPY ai-agent-scaffold-lite-trigger/ ai-agent-scaffold-lite-trigger/
COPY ai-agent-scaffold-lite-infrastructure/ ai-agent-scaffold-lite-infrastructure/
COPY ai-agent-scaffold-lite-app/ ai-agent-scaffold-lite-app/
RUN --mount=type=cache,target=/root/.m2 \
    mvn -B -ntp -pl ai-agent-scaffold-lite-app -am package -DskipTests
# SkillsTool resolves ClassPathResource to a filesystem directory. Keep classes
# and resources outside the JAR so resource-based skills also work in Docker.
RUN mkdir /workspace/application \
    && cd /workspace/application \
    && jar -xf /workspace/ai-agent-scaffold-lite-app/target/ai-agent-scaffold-lite-app.jar

FROM eclipse-temurin:17-jre-jammy AS runtime
LABEL maintainer="huangyuzhe"
WORKDIR /app

ENV TZ=Asia/Shanghai \
    SERVER_PORT=8091

RUN groupadd --gid 10001 app \
    && useradd --uid 10001 --gid app --no-create-home --shell /usr/sbin/nologin app \
    && mkdir -p /app/data/log \
    && chown -R app:app /app

COPY --from=build --chown=app:app /workspace/application/ /app/

USER app
EXPOSE 8091
# Supply credentials with docker run --env; JVM options use JAVA_TOOL_OPTIONS.
# Retain Spring Boot's indexed dependency order when launching the exploded app.
ENTRYPOINT ["java", "-cp", "/app", "org.springframework.boot.loader.launch.JarLauncher"]
