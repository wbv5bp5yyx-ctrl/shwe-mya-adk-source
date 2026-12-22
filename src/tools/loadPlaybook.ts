import { Autonomous, z } from '@botpress/runtime'
import { getProductionPlaybook } from '../conversations/workflowCatalog'

export default new Autonomous.Tool({
  name: 'loadProductionPlaybook',
  description: 'Load the complete captured Production playbook by its exact ID. The index in the system instructions is only for routing; load the full playbook before performing workflow-specific actions.',
  input: z.object({
    playbookId: z.string().min(1).describe('Exact playbook ID from the Production workflow index.'),
  }),
  output: z.object({
    status: z.enum(['loaded', 'not_found']),
    playbookId: z.string().optional(),
    title: z.string().optional(),
    trigger: z.any().optional(),
    instructions: z.string().optional(),
  }),
  handler: async ({ playbookId }) => {
    const playbook = getProductionPlaybook(playbookId)
    if (!playbook) return { status: 'not_found' as const }
    return {
      status: 'loaded' as const,
      playbookId: playbook.id,
      title: playbook.title,
      trigger: playbook.trigger,
      instructions: playbook.instructions,
    }
  },
})
