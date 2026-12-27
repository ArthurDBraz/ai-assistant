import assert from "node:assert/strict";
import test from "node:test";
import { GetIndoorConditionsTool } from "./get-indoor-conditions-tool.js";
import { HomeAssistantService } from "./home-assistant-service.js";

const entities = {
    temperature: "sensor.bme280_temperature",
    humidity: "sensor.bme280_humidity",
    pressure: "sensor.bme280_pressure",
};

test("returns current readings from the configured sensors", async () => {
    const service = new HomeAssistantService(
        "http://localhost:8123",
        "test-token",
        async (input) => {
            const url = input.toString();
            if (url.endsWith(entities.temperature)) {
                return new Response(JSON.stringify({
                    entity_id: entities.temperature,
                    state: "21.5",
                    last_changed: "2026-10-01T12:00:00Z",
                    last_updated: "2026-10-01T12:00:00Z",
                    attributes: { unit_of_measurement: "°C" },
                }));
            }
            if (url.endsWith(entities.humidity)) {
                return new Response(JSON.stringify({
                    entity_id: entities.humidity,
                    state: "48",
                    attributes: { unit_of_measurement: "%" },
                }));
            }
            return new Response(JSON.stringify({
                entity_id: entities.pressure,
                state: "1012",
                attributes: { unit_of_measurement: "hPa" },
            }));
        },
    );
    const tool = new GetIndoorConditionsTool(
        service,
        entities.temperature,
        entities.humidity,
        entities.pressure,
    );

    const result = await tool.execute({});

    assert.deepEqual(result, {
        readings: [
            {
                type: "temperature",
                entityId: entities.temperature,
                state: "21.5",
                last_changed: "2026-10-01T12:00:00Z",
                last_updated: "2026-10-01T12:00:00Z",
                attributes: { unit_of_measurement: "°C" },
            },
            {
                type: "humidity",
                entityId: entities.humidity,
                state: "48",
                last_changed: undefined,
                last_updated: undefined,
                attributes: { unit_of_measurement: "%" },
            },
            {
                type: "pressure",
                entityId: entities.pressure,
                state: "1012",
                last_changed: undefined,
                last_updated: undefined,
                attributes: { unit_of_measurement: "hPa" },
            },
        ],
    });
});

test("returns raw history samples for a valid range", async () => {
    const service = new HomeAssistantService(
        "http://localhost:8123",
        "test-token",
        async () => new Response(JSON.stringify([
            [{
                entity_id: entities.temperature,
                state: "21.5",
                last_changed: "2026-10-01T12:00:00Z",
                attributes: { unit_of_measurement: "°C" },
            }],
            [{
                entity_id: entities.humidity,
                state: "48",
                last_changed: "2026-10-01T12:00:00Z",
                attributes: { unit_of_measurement: "%" },
            }],
        ])),
    );
    const tool = new GetIndoorConditionsTool(
        service,
        entities.temperature,
        entities.humidity,
        entities.pressure,
    );

    const result = await tool.execute({
        startTime: "2026-10-01T00:00:00-03:00",
        endTime: "2026-10-01T01:00:00-03:00",
    });

    assert.equal((result as any).readings[0].entityId, entities.temperature);
    assert.equal((result as any).readings[0].samples[0].state, "21.5");
    assert.equal((result as any).readings[1].samples[0].state, "48");
    assert.deepEqual((result as any).readings[2].samples, []);
});

test("rejects partial, invalid, and reversed ranges", async () => {
    const tool = new GetIndoorConditionsTool(
        new HomeAssistantService("http://localhost:8123", "test-token"),
        entities.temperature,
        entities.humidity,
        entities.pressure,
    );

    assert.deepEqual(
        await tool.execute({ startTime: "2026-10-01T00:00:00Z" }),
        { error: "Provide both startTime and endTime, or omit both for current readings." },
    );
    assert.deepEqual(
        await tool.execute({
            startTime: "2026-10-01T00:00:00",
            endTime: "2026-10-01T01:00:00",
        }),
        { error: "startTime and endTime must be valid timezone-qualified ISO 8601 timestamps." },
    );
    assert.deepEqual(
        await tool.execute({
            startTime: "2026-10-01T02:00:00Z",
            endTime: "2026-10-01T01:00:00Z",
        }),
        { error: "startTime must be earlier than endTime." },
    );
});
