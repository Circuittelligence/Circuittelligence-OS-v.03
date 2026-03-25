-- Fix registry skill manifests to point at real tools (no mock_servers).
-- Apply on VPS DB.

UPDATE registry.skill_manifests
SET command = 'python3',
    args_template = '["-m", "tools.local_fs_mcp", "--payload", "{{execution_payload_json}}"]'::jsonb
WHERE manifest_id = (
  SELECT sm.manifest_id
  FROM registry.skill_definitions sd
  JOIN registry.skill_manifests sm ON sm.skill_id = sd.skill_id
  WHERE sd.name = 'local_fs_mcp'
  ORDER BY sm.created_at DESC
  LIMIT 1
);

UPDATE registry.skill_manifests
SET command = 'python3',
    args_template = '["-m", "tools.github_mcp", "--payload", "{{execution_payload_json}}"]'::jsonb
WHERE manifest_id = (
  SELECT sm.manifest_id
  FROM registry.skill_definitions sd
  JOIN registry.skill_manifests sm ON sm.skill_id = sd.skill_id
  WHERE sd.name = 'github_mcp'
  ORDER BY sm.created_at DESC
  LIMIT 1
);

UPDATE registry.skill_manifests
SET command = 'python3',
    args_template = '["-m", "tools.sql_query_mcp", "--payload", "{{execution_payload_json}}"]'::jsonb
WHERE manifest_id = (
  SELECT sm.manifest_id
  FROM registry.skill_definitions sd
  JOIN registry.skill_manifests sm ON sm.skill_id = sd.skill_id
  WHERE sd.name = 'sql_query_mcp'
  ORDER BY sm.created_at DESC
  LIMIT 1
);
