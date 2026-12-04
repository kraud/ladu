const { mapLimit } = require('../../lib/mapLimit');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('mapLimit', () => {
    it('runs at most `limit` items at the same time and keeps the order of the results', async () => {
        let running = 0;
        let most = 0;
        const results = await mapLimit([30, 5, 20, 1, 10], 2, async (ms, index) => {
            most = Math.max(most, ++running);
            await wait(ms);
            running--;
            return `${index}:${ms}`;
        });

        expect(results).toEqual(['0:30', '1:5', '2:20', '3:1', '4:10']);
        expect(most).toBe(2);
    });

    it('rejects when one item rejects, and starts no new item', async () => {
        const started = [];
        const run = mapLimit([1, 2, 3, 4], 1, async (item) => {
            started.push(item);
            if (item === 2) throw new Error('boom');
        });

        await expect(run).rejects.toThrow('boom');
        expect(started).toEqual([1, 2]);
    });
});
