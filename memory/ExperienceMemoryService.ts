import type {
  AgentExperienceNode,
  ExperienceUpdateEvent,
  ExperienceSummary
} from './types';

/**
 * Intrinsic Experience Memory Layer
 *
 * Manages lived operational competence for an agent line,
 * completely distinct from the shared Registry evidence.
 */
export interface ExperienceMemoryService {
  /**
   * Retrieves the aggregated experience summary for an agent's domain.
   */
  getExperienceSummary(agentId: string, domain: string): Promise<ExperienceSummary>;

  /**
   * Reinforces or demotes a memory node based exclusively on direct execution evidence.
   * Does NOT accept speculative updates.
   */
  updateExperience(event: ExperienceUpdateEvent): Promise<AgentExperienceNode>;

  /**
   * Queries specific experience nodes.
   */
  queryExperienceNodes(agentId: string, domain: string, queryOpts?: any): Promise<AgentExperienceNode[]>;
}
