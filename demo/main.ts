import type { Replica, Task } from '../src/replica.ts';
import { Network, Scheduler, simulate } from '../src/simulation.ts';

const DEVICES = [
  { id: 'phone', name: 'Phone' },
  { id: 'laptop', name: 'Laptop' },
  { id: 'tablet', name: 'Tablet' },
] as const;
const SYNC_INTERVAL = 1000;

const element = <T extends Element>(root: ParentNode, selector: string) =>
  root.querySelector(selector) as T;
const template = (id: string) =>
  element<HTMLTemplateElement>(document, `#${id}`).content.firstElementChild as HTMLElement;

const scheduler = new Scheduler();
const network = new Network(
  DEVICES.map((device) => device.id),
  scheduler,
  Math.random,
  { minLatency: 0, maxLatency: 0, loss: 0, duplication: 0 },
);

const latency = element<HTMLInputElement>(document, '#latency');
const loss = element<HTMLInputElement>(document, '#loss');

function applyConditions() {
  const max = Number(latency.value);
  network.conditions = {
    minLatency: max / 2,
    maxLatency: max,
    loss: Number(loss.value) / 100,
    duplication: 0.05,
  };
  element<HTMLOutputElement>(document, '#latency-value').value = `${max} ms`;
  element<HTMLOutputElement>(document, '#loss-value').value = `${loss.value}%`;
}
latency.addEventListener('input', applyConditions);
loss.addEventListener('input', applyConditions);
applyConditions();

type View = { replica: Replica; list: HTMLUListElement; sync: HTMLElement; rendered: string };

const views = DEVICES.map(({ id, name }, index): View => {
  const root = template('device-template').cloneNode(true) as HTMLElement;
  const replica = network.replica(id);
  element(root, 'h2').textContent = name;
  element<HTMLInputElement>(root, '.add input').setAttribute(
    'aria-label',
    `New task on the ${name}`,
  );

  element<HTMLInputElement>(root, '.online input').addEventListener('change', (event) => {
    const online = (event.target as HTMLInputElement).checked;
    if (online) network.offline.delete(id);
    else network.offline.add(id);
    root.classList.toggle('offline', !online);
  });

  element<HTMLFormElement>(root, '.add').addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const title = String(new FormData(form).get('title') ?? '').trim();
    if (title) replica.add(title);
    form.reset();
  });

  const list = element<HTMLUListElement>(root, '.tasks');
  const taskOf = (target: EventTarget | null) => (target as HTMLElement).closest('li')?.dataset.id;

  list.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest('button');
    const id = taskOf(event.target);
    if (!button || !id) return;
    const index = replica.tasks().findIndex((task) => task.id === id);
    if (button.classList.contains('up')) replica.move(id, Math.max(0, index - 1));
    if (button.classList.contains('down')) replica.move(id, index + 1);
    if (button.classList.contains('remove')) replica.remove(id);
  });

  list.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement;
    const id = taskOf(input);
    if (!id) return;
    if (input.classList.contains('done')) replica.toggle(id);
    const title = input.value.trim();
    if (input.classList.contains('title') && title) replica.rename(id, title);
  });

  scheduler.every(SYNC_INTERVAL, () => replica.tick(), (index * SYNC_INTERVAL) / DEVICES.length);
  element(document, '#devices').append(root);
  return { replica, list, sync: element(root, '.sync'), rendered: '' };
});

function reconcile(list: HTMLUListElement, tasks: Task[]) {
  const existing = new Map([...list.querySelectorAll('li')].map((item) => [item.dataset.id, item]));
  tasks.forEach((task, index) => {
    const item =
      existing.get(task.id) ?? (template('task-template').cloneNode(true) as HTMLLIElement);
    existing.delete(task.id);
    item.dataset.id = task.id;
    item.classList.toggle('is-done', task.done);
    element<HTMLInputElement>(item, '.done').checked = task.done;
    const title = element<HTMLInputElement>(item, '.title');
    if (document.activeElement !== title) title.value = task.title;
    if (list.children[index] !== item) list.insertBefore(item, list.children[index] ?? null);
  });
  for (const item of existing.values()) item.remove();
}

function render() {
  const vectors = views.map((view) => view.replica.vector());
  const latest: Record<string, number> = {};
  for (const vector of vectors) {
    for (const [origin, seq] of Object.entries(vector))
      latest[origin] = Math.max(latest[origin] ?? 0, seq);
  }

  for (const [index, view] of views.entries()) {
    const tasks = view.replica.tasks();
    const rendered = JSON.stringify(tasks);
    if (rendered !== view.rendered) {
      view.rendered = rendered;
      reconcile(view.list, tasks);
    }
    const vector = vectors[index] ?? {};
    const behind = Object.entries(latest).reduce(
      (sum, [origin, seq]) => sum + seq - (vector[origin] ?? 0),
      0,
    );
    view.sync.textContent = network.offline.has(view.replica.id)
      ? 'Offline. Edits stay on this device.'
      : behind === 0
        ? 'Up to date'
        : `${behind} ${behind === 1 ? 'update' : 'updates'} behind`;
  }

  const agree = new Set(views.map((view) => view.rendered)).size === 1;
  const agreement = element(document, '#agreement');
  agreement.textContent = agree ? 'All three replicas agree' : 'Replicas differ, waiting for sync';
  agreement.classList.toggle('agree', agree);
}

const phone = network.replica('phone');
phone.add('Buy coffee');
phone.add('Write the README');
network.replica('laptop').add('Book flights');

const started = performance.now();
function frame() {
  scheduler.runUntil(performance.now() - started);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const button = element<HTMLButtonElement>(document, '#simulate');
const result = element(document, '#simulation-result');

button.addEventListener('click', () => {
  const total = 1000;
  const begin = performance.now();
  let seed = 1;
  let ops = 0;
  button.disabled = true;

  const batch = () => {
    for (const end = Math.min(seed + 50, total + 1); seed < end; seed++) {
      const outcome = simulate(seed);
      ops += outcome.ops;
      if (!outcome.converged) {
        result.textContent = `Seed ${seed} failed: ${outcome.reason}.`;
        button.disabled = false;
        return;
      }
    }
    if (seed <= total) {
      result.textContent = `Running seed ${seed - 1} of ${total.toLocaleString('en')}`;
      setTimeout(batch);
      return;
    }
    const seconds = ((performance.now() - begin) / 1000).toFixed(1);
    result.textContent = `${total.toLocaleString('en')} of ${total.toLocaleString('en')} seeds converged: ${ops.toLocaleString('en')} operations in ${seconds} s.`;
    button.disabled = false;
  };
  batch();
});
