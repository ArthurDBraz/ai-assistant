import type { ToolSchema } from "../../llm/llm-client.js";
import type { Tool } from "../tool.js";
import type { HomeAssistantService } from "./home-assistant-service.js";

interface IndoorConditionsArgs {
    startTime?: unknown;
    endTime?: unknown;
}

interface HomeAssistantState {
    entity_id?: string;
    state?: string;
    last_changed?: string;
    last_updated?: string;
    attributes?: Record<string, unknown>;
}

export class GetIndoorConditionsTool implements Tool {
    readonly schema: ToolSchema = {
        name: "get_indoor_conditions",
        description: "Get the current or historical indoor temperature, humidity, and air pressure from configured BME280 sensors.",
        parameters: {
            type: "object",
            properties: {
                startTime: {
                    type: "string",
                    description: "Inclusive ISO 8601 start timestamp with a timezone",
                },
                endTime: {
                    type: "string",
                    description: "Exclusive ISO 8601 end timestamp with a timezone",
                },
            },
        },
    };

    constructor(
        private readonly homeAssistant: HomeAssistantService,
        private readonly temperatureEntityId: string,
        private readonly humidityEntityId: string,
        private readonly pressureEntityId: string,
    ) {}

    async execute(args: IndoorConditionsArgs): Promise<unknown> {
        const startTime = args.startTime;
        const endTime = args.endTime;

        if (startTime === undefined && endTime === undefined) {
            return this.getCurrent();
        }
        if (typeof startTime !== "string" || typeof endTime !== "string") {
            return { error: "Provide both startTime and endTime, or omit both for current readings." };
        }
        if (!this.isTimezoneQualifiedIso(startTime) || !this.isTimezoneQualifiedIso(endTime)) {
            return { error: "startTime and endTime must be valid timezone-qualified ISO 8601 timestamps." };
        }

        const start = Date.parse(startTime);
        const end = Date.parse(endTime);
        if (Number.isNaN(start) || Number.isNaN(end)) {
            return { error: "startTime and endTime must be valid timezone-qualified ISO 8601 timestamps." };
        }
        if (start >= end) {
            return { error: "startTime must be earlier than endTime." };
        }

        try {
            const entities = this.entityLabels();
            const history = await this.homeAssistant.getHistory(
                entities.map((entity) => entity.entityId),
                startTime,
                endTime,
            );
            return {
                startTime,
                endTime,
                readings: entities.map((entity) => ({
                    type: entity.type,
                    entityId: entity.entityId,
                    samples: this.samplesForEntity(history, entity.entityId),
                })),
            };
        } catch (_error) {
            return { error: "Error occurred while fetching indoor condition history." };
        }
    }

    private async getCurrent(): Promise<unknown> {
        try {
            const entities = this.entityLabels();
            const states = await Promise.all(
                entities.map(async (entity) => ({
                    type: entity.type,
                    entityId: entity.entityId,
                    state: await this.homeAssistant.getState(entity.entityId) as HomeAssistantState,
                })),
            );
            return {
                readings: states.map(({ type, entityId, state }) => ({
                    type,
                    entityId,
                    state: state.state,
                    last_changed: state.last_changed,
                    last_updated: state.last_updated,
                    attributes: state.attributes,
                })),
            };
        } catch (_error) {
            return { error: "Error occurred while fetching current indoor conditions." };
        }
    }

    private entityLabels(): { type: "temperature" | "humidity" | "pressure"; entityId: string }[] {
        return [
            { type: "temperature", entityId: this.temperatureEntityId },
            { type: "humidity", entityId: this.humidityEntityId },
            { type: "pressure", entityId: this.pressureEntityId },
        ];
    }

    private samplesForEntity(history: unknown, entityId: string): unknown[] {
        if (!Array.isArray(history)) {
            return [];
        }
        for (const group of history) {
            if (!Array.isArray(group)) {
                continue;
            }
            const match = group.find((sample) =>
                typeof sample === "object" &&
                sample !== null &&
                "entity_id" in sample &&
                (sample as HomeAssistantState).entity_id === entityId
            );
            if (match) {
                return group;
            }
        }
        return [];
    }

    private isTimezoneQualifiedIso(value: string): boolean {
        return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value);
    }
}
