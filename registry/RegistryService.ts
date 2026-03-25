import type {
  SkillDefinition,
  SkillManifest,
  PlaybookTemplate,
  CapabilityEvidence
} from './types';

/**
 * Capability Registry Service
 *
 * System of record for skills, APIs, playbooks, policies, and evidence.
 */
export interface RegistryService {
  /**
   * Retrieves the definition for a given skill.
   */
  getSkillDefinition(skillId: string): Promise<SkillDefinition | null>;

  /**
   * Retrieves the execution contract/manifest for a skill version.
   */
  getSkillManifest(skillId: string, version: string): Promise<SkillManifest | null>;

  /**
   * Retrieves a playbook template.
   */
  getPlaybookTemplate(playbookId: string): Promise<PlaybookTemplate | null>;

  /**
   * Queries capabilities allowed for a given domain and goal class.
   */
  queryCapabilities(domain: string, goalClass: string): Promise<{
    skills: SkillDefinition[];
    playbooks: PlaybookTemplate[];
  }>;

  /**
   * Writes execution evidence back to the registry.
   */
  recordEvidence(evidence: CapabilityEvidence): Promise<void>;
}
