const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildSandbox, makeRequire, makeApplyContext, releaseAllIntervals } = require('./fixtures/page-sandbox.cjs');
const { buildSettingsPage } = require('./fixtures/settings-render.cjs');

after(releaseAllIntervals);

test('the settings section registers one scalable, decorative icon in the host seat', () => {
	const page = buildSettingsPage();
	const icon = page.registrations.filter((entry) => entry.desc.name === 'settings.section.icon');
	assert.equal(icon.length, 1);
	assert.equal(icon[0].desc.id, page.section.desc.id);
	const element = icon[0].Component({ size: 20 });
	assert.equal(element.tag, 'svg');
	assert.equal(element.props.width, 20);
	assert.equal(element.props.height, 20);
	assert.equal(element.props['aria-hidden'], true);
	page.close();
});

test('the legacy icon hook yields to the slot and resumes only while its plugin is live', () => {
	const h = buildSandbox({});
	const entry = h.factory(makeRequire());
	const ctx = makeApplyContext(h);
	const originalInject = ctx.slots.inject;
	const originalRegister = ctx.slots.register;
	let activateIcon;
	let unregisters = 0;
	ctx.slots.inject = (name, factory) => {
		if (name === 'settings.section.icon') activateIcon = factory;
		else originalInject(name, factory);
	};
	ctx.slots.register = (descriptor, component) => {
		if (descriptor.name === 'settings.section.icon') {
			assert.equal(descriptor.id, 'dream-skin');
			assert.equal(typeof component, 'function');
			return () => { unregisters++; };
		}
		return originalRegister(descriptor, component);
	};
	entry.apply(ctx);
	assert.equal(h.window.__DSH_DREAM_SKIN_NAV__.armed, true);
	const registerIcon = ctx.slots.register;
	ctx.slots.register = () => { throw new Error('icon unavailable'); };
	assert.doesNotThrow(() => activateIcon());
	assert.equal(h.window.__DSH_DREAM_SKIN_NAV__.armed, true);
	ctx.slots.register = registerIcon;
	const removeIcon = activateIcon();
	assert.equal(h.window.__DSH_DREAM_SKIN_NAV__.armed, false);
	removeIcon();
	assert.equal(unregisters, 1);
	assert.equal(h.window.__DSH_DREAM_SKIN_NAV__.armed, true);
	const removeAgain = activateIcon();
	for (const dispose of ctx.disposers) dispose();
	removeAgain();
	assert.equal(unregisters, 2);
	assert.equal(h.window.__DSH_DREAM_SKIN_NAV__.armed, false);
});
