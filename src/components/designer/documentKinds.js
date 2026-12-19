/**
 * The Designer Hub's document pages (sidebar dropdown), grouped the way a project runs.
 * Shared by the sidebar, the pages and the API.
 */
export const DOC_KINDS = [
  { id: 'proposals', group: 'Sell', label: 'Proposals', title: 'Proposals.', accent: 'Win the project.', blurb: 'Your proposal templates and every proposal you send.' },
  { id: 'contracts', group: 'Sell', label: 'Contracts', title: 'Contracts.', accent: 'Clear from day one.', blurb: 'Design agreements and terms your clients sign.' },
  { id: 'investment-guide', group: 'Sell', label: 'Investment guide', title: 'Investment guide.', accent: 'What working together costs.', blurb: 'How you price, what each service includes, what clients invest.' },
  { id: 'welcome-guide', group: 'Onboard', label: 'Welcome guide', title: 'Welcome guide.', accent: 'Start every client well.', blurb: 'What happens next, how you work, and what you need from them.' },
  { id: 'questionnaire', group: 'Onboard', label: 'Client questionnaire', title: 'Client questionnaire.', accent: 'Know how they live.', blurb: 'The questions every new client answers before the design starts.' },
  { id: 'moodboards', group: 'Design', label: 'Mood board templates', title: 'Mood boards.', accent: 'Show the direction.', blurb: 'Layouts for presenting a concept, palette and materials.' },
  { id: 'portfolio', group: 'Design', label: 'Portfolio', title: 'Portfolio.', accent: 'Your best work.', blurb: 'Finished projects, photos and case studies to share.' }
];

export const DOC_KIND_IDS = DOC_KINDS.map((k) => k.id);
export const docKind = (id) => DOC_KINDS.find((k) => k.id === id) || null;

/** Dashboard tab id for a kind ('designer-proposals'), and back. */
export const docTab = (id) => `designer-${id}`;
export const kindFromTab = (tab) => (typeof tab === 'string' && tab.startsWith('designer-') ? docKind(tab.slice('designer-'.length))?.id || null : null);

/** Files you can upload as a template. */
export const UPLOAD_TYPES = {
  'application/pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'application/msword': 'Word',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint',
  'image/jpeg': 'Image',
  'image/png': 'Image',
  'image/webp': 'Image'
};
export const UPLOAD_ACCEPT = '.pdf,.doc,.docx,.pptx,.jpg,.jpeg,.png,.webp';
export const MAX_UPLOAD_BYTES = 40 * 1024 * 1024;

export function fileKindLabel(contentType, name = '') {
  if (UPLOAD_TYPES[contentType]) return UPLOAD_TYPES[contentType];
  const ext = String(name).split('.').pop().toLowerCase();
  return { pdf: 'PDF', doc: 'Word', docx: 'Word', pptx: 'PowerPoint', jpg: 'Image', jpeg: 'Image', png: 'Image', webp: 'Image' }[ext] || 'File';
}
