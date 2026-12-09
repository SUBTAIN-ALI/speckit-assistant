"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STATUS_CLS = exports.PRIORITY_CLS = exports.STATUS_LABELS = exports.PRIORITY_LABELS = exports.TYPE_LABELS = void 0;
exports.TYPE_LABELS = {
    functional: 'Functional',
    'non-functional': 'Non-functional',
    constraint: 'Constraint',
    assumption: 'Assumption',
    'open-question': 'Open question',
};
exports.PRIORITY_LABELS = {
    must: 'Must',
    should: 'Should',
    could: 'Could',
    wont: 'Won’t',
};
exports.STATUS_LABELS = {
    draft: 'Draft',
    accepted: 'Accepted',
    rejected: 'Rejected',
};
exports.PRIORITY_CLS = {
    must: 'bg-red-500/10 text-red-700 dark:text-red-400',
    should: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    could: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
    wont: 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-400',
};
exports.STATUS_CLS = {
    draft: 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-400',
    accepted: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    rejected: 'bg-red-500/10 text-red-700 dark:text-red-400 line-through',
};
