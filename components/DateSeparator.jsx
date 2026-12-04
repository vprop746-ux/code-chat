'use client';

import React from 'react';

const DateSeparator = React.memo(function DateSeparator({ label }) {
  return (
    <div className="date-separator" role="separator">
      <span>{label}</span>
    </div>
  );
});

export default DateSeparator;

