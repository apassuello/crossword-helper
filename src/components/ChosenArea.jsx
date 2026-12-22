import React from 'react';

const spanOf = (one, many, from, to) => (from === to ? `${one} ${from + 1}` : `${many} ${from + 1} to ${to + 1}`);
const areaInWords = ({ top, left, bottom, right }) => `${spanOf('row', 'rows', top, bottom)}, ${spanOf('column', 'columns', left, right)}`;

/** The rectangle marked on the grid, and the buttons that ask for one, replace it or take it away. */
export default function ChosenArea({ area, choosing, onChoosing, onClear, clearLabel = 'Clear', buttonClass }) {
  return (
    <>
      {choosing ? (
        <>
          <span>Drag a rectangle on the grid.</span>
          <button type="button" className={buttonClass} onClick={() => onChoosing(false)}>
            Cancel
          </button>
        </>
      ) : (
        <>
          {area && <span>{`Area: ${areaInWords(area)}.`}</span>}
          <button type="button" className={buttonClass} onClick={() => onChoosing(true)}>
            {area ? 'Choose another' : 'Choose an area'}
          </button>
          {area && (
            <button type="button" className={buttonClass} onClick={onClear}>
              {clearLabel}
            </button>
          )}
        </>
      )}
    </>
  );
}
