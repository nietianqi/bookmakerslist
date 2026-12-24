FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
COPY . .
RUN chmod +x mvnw && ./mvnw -q -B package -DskipTests

FROM eclipse-temurin:21-jre
RUN useradd --system app
USER app
COPY --from=build /src/target/app.jar /app.jar
ENV HOST=0.0.0.0
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app.jar"]
