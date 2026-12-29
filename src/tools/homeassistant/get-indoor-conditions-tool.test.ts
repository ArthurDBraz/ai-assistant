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
                value: 21.5,
                unit: "°C",
                observedAt: "2026-10-01T12:00:00Z",
            },
            {
                type: "humidity",
                entityId: entities.humidity,
                value: 48,
                unit: "%",
                observedAt: undefined,
            },
            {
                type: "pressure",
                entityId: entities.pressure,
                value: 1012,
                unit: "hPa",
                observedAt: undefined,
            },
        ],
    });
});

test("aggregates historical readings into hourly averages and null empty hours", async () => {
    const service = new HomeAssistantService(
        "http://localhost:8123",
        "test-token",
        async () => new Response(JSON.stringify([
            [{
                entity_id: entities.temperature,
                state: "20",
                last_changed: "2026-10-01T00:05:00Z",
                attributes: { unit_of_measurement: "°C", ignored: "large attribute" },
            }, {
                entity_id: entities.temperature,
                state: "22",
                last_changed: "2026-10-01T00:50:00Z",
                attributes: { unit_of_measurement: "°C" },
            }, {
                entity_id: entities.temperature,
                state: "unavailable",
                last_changed: "2026-10-01T01:15:00Z",
                attributes: { unit_of_measurement: "°C" },
            }, {
                entity_id: entities.temperature,
                state: "28",
                last_changed: "2026-10-01T03:00:00Z",
                attributes: { unit_of_measurement: "°C" },
            }],
            [{
                entity_id: entities.humidity,
                state: "50",
                last_changed: "2026-10-01T01:10:00Z",
                attributes: { unit_of_measurement: "%" },
            }, {
                entity_id: entities.humidity,
                state: "70",
                last_changed: "2026-10-01T02:45:00Z",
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
        startTime: "2026-10-01T00:00:00Z",
        endTime: "2026-10-01T03:00:00Z",
    });

    assert.deepEqual((result as any).readings, [
        {
            type: "temperature",
            entityId: entities.temperature,
            unit: "°C",
            hourlyAverages: [
                { hour: "2026-10-01T00:00:00.000Z", average: 21 },
                { hour: "2026-10-01T01:00:00.000Z", average: null },
                { hour: "2026-10-01T02:00:00.000Z", average: null },
            ],
        },
        {
            type: "humidity",
            entityId: entities.humidity,
            unit: "%",
            hourlyAverages: [
                { hour: "2026-10-01T00:00:00.000Z", average: null },
                { hour: "2026-10-01T01:00:00.000Z", average: 50 },
                { hour: "2026-10-01T02:00:00.000Z", average: 70 },
            ],
        },
        {
            type: "pressure",
            entityId: entities.pressure,
            unit: undefined,
            hourlyAverages: [
                { hour: "2026-10-01T00:00:00.000Z", average: null },
                { hour: "2026-10-01T01:00:00.000Z", average: null },
                { hour: "2026-10-01T02:00:00.000Z", average: null },
            ],
        },
    ]);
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
