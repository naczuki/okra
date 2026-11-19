// Markdown から作った HTML を表示する前に消毒する（ブラウザ専用）。
import DOMPurify from 'dompurify';

let configured = false;

function configure() {
	if (configured) return;
	configured = true;
	DOMPurify.addHook('afterSanitizeAttributes', (node) => {
		if (node.tagName === 'A') {
			const href = node.getAttribute('href') ?? '';
			if (/^https?:/i.test(href)) {
				node.setAttribute('target', '_blank');
				node.setAttribute('rel', 'noopener noreferrer');
			}
		}
		if (node.tagName === 'IMG') {
			const src = node.getAttribute('src') ?? '';
			if (!/^https?:/i.test(src)) node.removeAttribute('src');
			node.setAttribute('loading', 'lazy');
			node.setAttribute('decoding', 'async');
			node.setAttribute('referrerpolicy', 'no-referrer');
		}
	});
}

export function sanitizeHtml(html: string): string {
	configure();
	return DOMPurify.sanitize(html, {
		ADD_ATTR: ['target'],
		FORBID_TAGS: ['style', 'form', 'input', 'textarea', 'select', 'iframe', 'object', 'embed']
	});
}
