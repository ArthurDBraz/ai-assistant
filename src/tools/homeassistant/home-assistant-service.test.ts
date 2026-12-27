import assert from "node:assert/strict";
import test from "node:test";
import { HomeAssistantService } from "./home-assistant-service.js";

test("retrieves Home Assistant history for multiple entities", async () => {
    let requestedUrl: URL | undefined;
    let requestedHeaders: unknown;
    const service = new HomeAssistantService(
        "http://localhost:8123",
        "test-token",
        async (input, init) => {
            requestedUrl = new URL(input.toString());
            requestedHeaders = init?.headers;
            return new Response(JSON.stringify([
                [{ entity_id: "sensor.bme280_temperature", state: "21.5" }],
            ]));
        },
    );

    const history = await service.getHistory(
        ["sensor.bme280_temperature", "sensor.bme280_humidity", "sensor.bme280_pressure"],
        "2026-10-01T00:00:00-03:00",
        "2026-10-01T01:00:00-03:00",
    );

    assert.equal(requestedUrl?.origin, "http://localhost:8123");
    assert.equal(requestedUrl?.pathname, "/api/history/period/2026-10-01T00%3A00%3A00-03%3A00");
    assert.equal(
        requestedUrl?.searchParams.get("filter_entity_id"),
        "sensor.bme280_temperature,sensor.bme280_humidity,sensor.bme280_pressure",
    );
    assert.equal(requestedUrl?.searchParams.get("end_time"), "2026-10-01T01:00:00-03:00");
    assert.equal((requestedHeaders as Record<string, string>).Authorization, "Bearer test-token");
    assert.equal((requestedHeaders as Record<string, string>)["Content-Type"], "application/json");
    assert.equal(history[0]?.[0]?.state, "21.5");
});

test("includes the status and response text for failed history requests", async () => {
    const service = new HomeAssistantService(
        "http://localhost:8123",
        "test-token",
        async () => new Response("unauthorized", { status: 401 }),
    );

    await assert.rejects(
        service.getHistory(["sensor.bme280_temperature"], "2026-10-01T00:00:00Z", "2026-10-01T01:00:00Z"),
        /401: unauthorized/,
    );
});
