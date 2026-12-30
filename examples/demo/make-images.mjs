// Draws the screens of the demo flow. Run it only to redraw them: the images are in the repository.
import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'

const W = 390
const H = 844

const light = {
  ink: '#18181b', muted: '#71717a', line: '#e4e4e7', accent: '#2563eb', danger: '#dc2626',
  page: '#fafafa', card: '#fff', soft: '#dbeafe', softDanger: '#fee2e2', success: '#16a34a',
  covers: ['#bfdbfe', '#fde68a', '#bbf7d0'],
}
const dark = {
  ink: '#f4f4f5', muted: '#a1a1aa', line: '#3f3f46', accent: '#3b82f6', danger: '#f87171',
  page: '#18181b', card: '#27272a', soft: '#1e3a8a', softDanger: '#7f1d1d', success: '#4ade80',
  covers: ['#1d4ed8', '#a16207', '#15803d'],
}

/** The screens in one theme: file name → svg content. */
function draw({ ink, muted, line, accent, danger, page, card, soft, softDanger, success, covers }) {

  const text = (x, y, value, { size = 16, weight = 400, fill = ink, anchor = 'start' } = {}) =>
    `<text x="${x}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${value}</text>`
  const button = (y, label, { fill = accent, color = '#fff', stroke = 'none' } = {}) =>
    `<rect x="24" y="${y}" width="342" height="52" rx="14" fill="${fill}" stroke="${stroke}"/>${text(195, y + 32, label, { weight: 600, fill: color, anchor: 'middle' })}`
  const field = (y, label, value, { error = false } = {}) =>
    `${text(24, y - 10, label, { size: 14, fill: muted })}<rect x="24" y="${y}" width="342" height="52" rx="12" fill="${card}" stroke="${error ? danger : line}" stroke-width="${error ? 2 : 1}"/>${text(40, y + 32, value)}`
  const chip = (x, y, w, label, on) =>
    `<rect x="${x}" y="${y}" width="${w}" height="40" rx="20" fill="${on ? accent : card}" stroke="${on ? accent : line}"/>${text(x + w / 2, y + 26, label, { size: 15, fill: on ? '#fff' : ink, anchor: 'middle' })}`
  const title = (y, a, b) => text(24, y, a, { size: 28, weight: 700 }) + (b ? text(24, y + 34, b, { size: 28, weight: 700 }) : '')

  const screens = {
    welcome: `<circle cx="195" cy="290" r="84" fill="${soft}"/><circle cx="195" cy="290" r="44" fill="${accent}"/>
      ${text(195, 450, 'Read 10 minutes a day', { size: 26, weight: 700, anchor: 'middle' })}
      ${text(195, 486, 'We’ll pick books that match your interests', { fill: muted, anchor: 'middle' })}
      ${button(700, 'Get started')}${text(195, 790, 'I already have an account', { fill: accent, weight: 600, anchor: 'middle' })}`,
    signup: `${title(130, 'Create an account')}${field(210, 'Email', 'anna@example.com')}${field(310, 'Password', '••••••••')}
      ${button(700, 'Continue')}`,
    interests: `${title(130, 'What are you', 'interested in?')}${text(24, 204, 'Pick at least three topics', { fill: muted })}
      ${chip(24, 240, 110, 'Science', true)}${chip(144, 240, 130, 'History', false)}${chip(24, 292, 150, 'Psychology', true)}
      ${chip(184, 292, 110, 'Business', true)}${chip(24, 344, 130, 'Sci-fi', false)}${chip(164, 344, 120, 'Biographies', false)}
      ${button(700, 'Continue')}`,
    feed: `${title(130, 'For you')}${[0, 1, 2]
      .map(
        (i) => `<rect x="24" y="${170 + i * 172}" width="342" height="152" rx="18" fill="${card}" stroke="${line}"/>
        <rect x="40" y="${186 + i * 172}" width="84" height="120" rx="10" fill="${covers[i]}"/>
        ${text(140, 214 + i * 172, ['The Quiet Universe', 'Why We Hurry', 'First Hundred Days'][i], { weight: 600, size: 15 })}
        ${text(140, 240 + i * 172, ['Nora Whitfield', 'Tom Alder', 'Priya Raman'][i], { size: 14, fill: muted })}
        ${text(140, 290 + i * 172, ['12 min', '9 min', '10 min'][i], { size: 14, fill: accent, weight: 600 })}`,
      )
      .join('')}`,
    'email-taken': `${title(130, 'Create an account')}${field(210, 'Email', 'anna@example.com', { error: true })}
      ${text(24, 286, 'This email already has an account', { size: 14, fill: danger })}${field(340, 'Password', '••••••••')}
      ${button(700, 'Sign in with this email')}`,
    'net-error': `<circle cx="195" cy="310" r="60" fill="${softDanger}"/>${text(195, 328, '!', { size: 52, weight: 700, fill: danger, anchor: 'middle' })}
      ${text(195, 430, 'No connection', { size: 24, weight: 700, anchor: 'middle' })}
      ${text(195, 464, 'Check your internet and try again', { fill: muted, anchor: 'middle' })}
      ${button(700, 'Try again', { fill: card, color: ink, stroke: line })}`,
    'interests-v2': `${title(130, 'What are you', 'interested in?')}${text(24, 204, '3 of 3 selected', { fill: success, weight: 600 })}
      ${chip(24, 240, 110, 'Science', true)}${chip(144, 240, 130, 'History', false)}${chip(24, 292, 150, 'Psychology', true)}
      ${chip(184, 292, 110, 'Business', true)}${chip(24, 344, 130, 'Sci-fi', false)}${chip(164, 344, 120, 'Biographies', false)}
      ${button(700, 'Find my books')}`,
  }

  return Object.entries(screens).map(([name, content]) => [
    name,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${page}"/>${text(24, 34, '9:41', { size: 15, weight: 600 })}${content}</svg>`,
  ])
}

const dir = new URL('./images/', import.meta.url)
await mkdir(dir, { recursive: true })
for (const [suffix, theme] of [['', light], ['-dark', dark]]) {
  for (const [name, svg] of draw(theme)) {
    await sharp(Buffer.from(svg), { density: 144 }).png({ palette: true }).toFile(new URL(`${name}${suffix}.png`, dir).pathname)
  }
}
