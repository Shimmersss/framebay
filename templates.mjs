import { teachingTemplates } from './web/courses.js'
import { lessonId, parseLesson } from './web/lesson.js'
import { scene, validate } from './web/project.js'

export function listProjectTemplates() {
  const project = validate(
    {
      name: '信号之间 · 动效模板',
      ratio: '16:9',
      scenes: [
        scene({
          title: '沙丘电台',
          caption: '日落前，我按了三下电键',
          narration: '日落前，我按了三下电键。',
          style: 'dune',
          effect: 'warm',
          duration: 3.5,
        }),
        scene({
          title: '穿过夜空',
          caption: '三道脉冲，飞向星环',
          narration: '三道脉冲，飞向星环。',
          style: 'wave',
          effect: 'zoom',
          duration: 3.5,
        }),
        scene({
          title: '回信',
          caption: '星环那头，也闪了三下',
          narration: '星环那头，也闪了三下。',
          style: 'orbit',
          effect: 'fade',
          duration: 4,
        }),
      ],
    },
    new Map(),
  )
  return {
    templates: [
      {
        id: 'signal-study',
        name: project.name,
        description: '从沙丘电台到星环的三镜短片，含字幕和旁白文案，无需导入素材。',
        project,
      },
      {
        id: lessonId,
        name: '双人教学 · 派蒙与芙宁娜',
        description: '上方演示知识点，下方按台词切换立绘、气泡和双人配音。',
        project: parseLesson([
          '派蒙：复习时，怎么知道自己真的学会了？',
          '芙宁娜：先把书合起来，用自己的话讲一遍。',
          '派蒙：那我怎么让人工智能帮我检查呢？',
          '芙宁娜：把讲义发给它，让它找出遗漏，再出一道练习题。',
        ].join('\n'), '用 AI 检查复习效果'),
      },
      ...teachingTemplates(),
    ],
  }
}
