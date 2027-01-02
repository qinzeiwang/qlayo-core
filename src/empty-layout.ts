import {tx} from './i18n';

export type EmptyReason='limit'|'isolated'|'shadow'|'edge'|'area'|'obstacle'|'size';

export function emptyLayoutHint(reason?:EmptyReason){
 switch(reason){
  case 'limit':return tx('已达到项目组件数量上限。');
  case 'isolated':return tx('仅剩零散组件，已按孤立组件规则移除。');
  case 'shadow':return tx('可放置的位置未通过阴影校核。请检查遮挡物、校核时段和时区。');
  case 'edge':return tx('留出边距后空间不足。请检查屋面四周或屋脊间距。');
  case 'area':return tx('限定区域内没有可用位置。请检查范围、边距和组件尺寸。');
  case 'obstacle':return tx('未找到连续可用空间。请检查障碍物、禁布区和边距。');
  case 'size':return tx('可用空间不足。请检查区域尺寸、组件规格和间距。');
 }
}
