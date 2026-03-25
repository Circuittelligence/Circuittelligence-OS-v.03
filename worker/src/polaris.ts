import { DurableObject } from "cloudflare:workers";

export type PolarisState = 'idle' | 'pending_retrieval' | 'governance_review' | 'executing';

export class SessionState extends DurableObject {
  private state: PolarisState = 'idle';

  constructor(ctx: any, env: any) {
    super(ctx, env);

    // Initialize state from storage if it exists, otherwise start idle
    ctx.blockConcurrencyWhile(async () => {
      const storedState = await this.ctx.storage.get<PolarisState>('polarisState');
      if (storedState) {
        this.state = storedState;
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/state') {
      return new Response(JSON.stringify({ state: this.state }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (request.method === 'POST' && url.pathname === '/transition') {
      try {
        const body = await request.json() as { state: PolarisState };
        if (body.state) {
          this.state = body.state;
          await this.ctx.storage.put('polarisState', this.state);
          console.log(`[POLARIS] State transitioned to: ${this.state}`);
          return new Response(JSON.stringify({ success: true, state: this.state }), {
            headers: { 'Content-Type': 'application/json' }
          });
        }
      } catch (e) {
        return new Response("Bad Request", { status: 400 });
      }
    }

    return new Response("Not Found", { status: 404 });
  }
}
