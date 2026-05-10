import path from 'path';
import fs from 'fs/promises';
import dotenv from 'dotenv';

dotenv.config();

export interface ChapterMeta {
  number: string;
  title: string;
  volume?: string;
  status: 'translated' | 'pending';
  hasImage: boolean;
  createdAt: string;
}

export interface ProjectConfig {
  id: string;
  title: string;
  author?: string;
  genre: string;
  description: string;
  glossary: string;
  instructions: string;
  systemPrompt: string;
  chapters: ChapterMeta[];
  createdAt: string;
}

function getDataDir(): string {
  return process.env.DATA_DIR ?? './data';
}

export function getProjectDir(userId: string, projectId: string): string {
  return path.join(getDataDir(), 'projects', userId, projectId);
}

export async function readConfig(projectDir: string): Promise<ProjectConfig> {
  const configPath = path.join(projectDir, 'config.json');
  const raw = await fs.readFile(configPath, 'utf-8');
  return JSON.parse(raw) as ProjectConfig;
}

export async function saveConfig(projectDir: string, config: ProjectConfig): Promise<void> {
  const configPath = path.join(projectDir, 'config.json');
  await fs.writeFile(configPath, JSON.stringify(config, null, 2), 'utf-8');
}

export async function listProjects(userId: string): Promise<ProjectConfig[]> {
  const userDir = path.join(getDataDir(), 'projects', userId);

  try {
    const entries = await fs.readdir(userDir, { withFileTypes: true });
    const projects: ProjectConfig[] = [];

    for (const entry of entries) {
      if (entry.isDirectory()) {
        try {
          const projectDir = path.join(userDir, entry.name);
          const config = await readConfig(projectDir);
          projects.push(config);
        } catch {
          // Skip malformed project directories
        }
      }
    }

    // Sort by createdAt descending
    projects.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return projects;
  } catch {
    return [];
  }
}

export async function ensureProjectDirs(projectDir: string): Promise<void> {
  await fs.mkdir(path.join(projectDir, 'chapters'), { recursive: true });
  await fs.mkdir(path.join(projectDir, 'origin'), { recursive: true });
  await fs.mkdir(path.join(projectDir, 'images'), { recursive: true });
}

export function getChapterPath(projectDir: string, chapterNumber: string): string {
  return path.join(projectDir, 'chapters', `ch_${chapterNumber}.docx`);
}

export function getOriginPath(projectDir: string, chapterNumber: string): string {
  return path.join(projectDir, 'origin', `ch_${chapterNumber}.docx`);
}

export async function hasOrigin(projectDir: string, chapterNumber: string): Promise<boolean> {
  try {
    await fs.access(getOriginPath(projectDir, chapterNumber));
    return true;
  } catch {
    return false;
  }
}
