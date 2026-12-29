import type { ToolSchema } from "../../llm/llm-client.js";
import type { Tool } from "../tool.js";
import type { HomeAssistantService } from "./home-assistant-service.js";

interface IndoorConditionsArgs {
    startTime?: unknown;
    endTime?: unknown;
}

interface HomeAssistantState {
    entity_id?: string;
    state?: unknown;
    last_changed?: string;
    last_updated?: string;
    attributes?: Record<string, unknown>;
}

interface HourlyAverage {
    hour: string;
    average: number | null;
}

export class GetIndoorConditionsTool implements Tool {
    readonly schema: ToolSchema = {
        name: "get_indoor_conditions",
        description: "Get compact current sensor readings or hourly average historical readings for indoor temperature, humidity, and air pressure. Historical hours without numeric readings return null.",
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
                    unit: this.unitForEntity(history, entity.entityId),
                    hourlyAverages: this.hourlyAverages(
                        history,
                        entity.entityId,
                        start,
                        end,
                    ),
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
                    value: this.numericValue(state.state),
                    unit: this.unitOf(state),
                    observedAt: state.last_updated ?? state.last_changed,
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

    private samplesForEntity(history: unknown, entityId: string): HomeAssistantState[] {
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
                return group.filter(
                    (sample): sample is HomeAssistantState =>
                        typeof sample === "object" &&
                        sample !== null &&
                        "entity_id" in sample &&
                        (sample as HomeAssistantState).entity_id === entityId,
                );
            }
        }
        return [];
    }

    private hourlyAverages(
        history: unknown,
        entityId: string,
        start: number,
        end: number,
    ): HourlyAverage[] {
        const hourMilliseconds = 60 * 60 * 1000;
        const firstHour = Math.floor(start / hourMilliseconds) * hourMilliseconds;
        const samplesByHour = new Map<number, number[]>();

        for (const sample of this.samplesForEntity(history, entityId)) {
            const timestamp = sample.last_changed ?? sample.last_updated;
            const time = timestamp ? Date.parse(timestamp) : Number.NaN;
            const value = this.numericValue(sample.state);
            if (
                Number.isNaN(time) ||
                time < start ||
                time >= end ||
                value === null
            ) {
                continue;
            }
            const hour = Math.floor(time / hourMilliseconds) * hourMilliseconds;
            const values = samplesByHour.get(hour) ?? [];
            values.push(value);
            samplesByHour.set(hour, values);
        }

        const hourlyAverages: HourlyAverage[] = [];
        for (let hour = firstHour; hour < end; hour += hourMilliseconds) {
            const values = samplesByHour.get(hour);
            hourlyAverages.push({
                hour: new Date(hour).toISOString(),
                average: values
                    ? values.reduce((sum, value) => sum + value, 0) / values.length
                    : null,
            });
        }
        return hourlyAverages;
    }

    private unitForEntity(history: unknown, entityId: string): string | undefined {
        const sample = this.samplesForEntity(history, entityId).find(
            (candidate) => this.unitOf(candidate) !== undefined,
        );
        return sample ? this.unitOf(sample) : undefined;
    }

    private unitOf(state: HomeAssistantState): string | undefined {
        const unit = state.attributes?.unit_of_measurement;
        return typeof unit === "string" ? unit : undefined;
    }

    private numericValue(state: unknown): number | null {
        if (typeof state === "number") {
            return Number.isFinite(state) ? state : null;
        }
        if (typeof state !== "string" || state.trim() === "") {
            return null;
        }
        const value = Number(state);
        return Number.isFinite(value) ? value : null;
    }

    private isTimezoneQualifiedIso(value: string): boolean {
        return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value);
    }
}
