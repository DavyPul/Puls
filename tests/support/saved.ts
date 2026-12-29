import type { Data } from '../../app/core'
import { backupFile } from '../../client/puls'

export const exportData = async (data: Data, demo = false) => (await backupFile(data, async () => undefined, demo)).file
