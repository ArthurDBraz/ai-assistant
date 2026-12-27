export class HomeAssistantService {
    constructor(
        private readonly baseUrl: string,
        private readonly token: string,
        private readonly fetchFn: typeof fetch = fetch,
    ) {}

    async getState(entityId: string): Promise<any> {
        const response = await this.fetchFn(
            `${this.baseUrl}/api/states/${entityId}`,
            {
                method: "GET",
                headers: this.headers(),
            }
        );
        if (!response.ok) {
            throw new Error(
                `Home Assistant returned ${response.status}: ${await response.text()}`
            );
        }
        return response.json();
    }

    async getStates(): Promise<any> {
        const response = await this.fetchFn(
            `${this.baseUrl}/api/states`,
            {
                method: "GET",
                headers: this.headers(),
            }
        );
        if (!response.ok) {
            throw new Error(
                `Home Assistant returned ${response.status}: ${await response.text()}`
            );
        }
        return response.json();
    }

    async getHistory(entityIds: string[], startTime: string, endTime: string): Promise<any[]> {
        const url = new URL(`${this.baseUrl}/api/history/period`);
        url.pathname = `${url.pathname}/${encodeURIComponent(startTime)}`;
        url.searchParams.set("filter_entity_id", entityIds.join(","));
        url.searchParams.set("end_time", endTime);

        const response = await this.fetchFn(url, {
            method: "GET",
            headers: this.headers(),
        });
        if (!response.ok) {
            throw new Error(
                `Home Assistant returned ${response.status}: ${await response.text()}`
            );
        }
        return await response.json() as any[];
    }

    async setState(entityId: string, state: any): Promise<void> {
        const response = await this.fetchFn(
            `${this.baseUrl}/api/states/${entityId}`,
            {
                method: "POST",
                headers: this.headers(),
                body: JSON.stringify(state),
            }
        );

        if (!response.ok) {
            throw new Error(
                `Home Assistant returned ${response.status}: ${await response.text()}`
            );
        }
    }

    private headers(): Record<string, string> {
        return {
            Authorization: `Bearer ${this.token}`,
            "Content-Type": "application/json",
        };
    }
}
