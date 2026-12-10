import { readFile } from 'node:fs/promises';

export const wikiAgentLabels = {
  discovery: '源码勘察',
  planning: '目录规划',
  evidence: '取证',
  writing: '正文写作',
  verification: '内容核验',
  cards: '知识卡片',
} as const;

export type WikiAgentRole = keyof typeof wikiAgentLabels;

type LoadAgentSkillParams = {
  readonly role: WikiAgentRole;
  readonly signal: AbortSignal;
};

/** 每个角色只加载安装包内自己的 Skill。 */
export async function loadAgentSkill(params: LoadAgentSkillParams): Promise<string> {
  const file = new URL(`./skills/wiki-${params.role}/SKILL.md`, import.meta.url);
  const skill = (
    await readFile(file, { encoding: 'utf8', signal: params.signal })
  ).trim();
  if (!skill)
    throw new Error(`${wikiAgentLabels[params.role]} Agent 的 Skill 内容为空。`);
  return skill;
}
