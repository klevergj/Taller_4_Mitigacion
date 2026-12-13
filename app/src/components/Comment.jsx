import React from "react";

function comment(props) {
    return (
        <div style={{ textAlign: "center", marginTop: 100 }}>
            <input
                type="text"
                value={props.value || ""}
                onChange={props.change}
                style={{
                    height: 60,
                    width: 600,
                    marginBottom: 30,
                }}
            ></input>
            <br />
            <button
                type="button"
                className="btn btn-lg btn-outline-primary"
                onClick={props.click}
            >
                Comment :)
            </button>
        </div>
    );
}

export default comment;
