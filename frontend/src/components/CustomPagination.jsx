import React from 'react';
const CustomPagination = (props) => {
  return (
    <div className="custom-pagination">
      <button 
        onClick={() => props.api.paginationGoToPreviousPage()} 
        disabled={props.api.paginationGetCurrentPage() === 0}
        aria-label="Previous page"  
      >
        &#8592; 
      </button>
      <button 
        onClick={() => props.api.paginationGoToNextPage()} 
        disabled={props.api.paginationGetCurrentPage() + 1 === props.api.paginationGetTotalPages()}
        aria-label="Next page"  
      >
        &#8594; 
      </button>
    </div>
  );
};

export default CustomPagination;
